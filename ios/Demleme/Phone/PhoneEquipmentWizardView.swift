import SwiftUI

struct PhoneEquipmentWizardState: Equatable, Sendable {
    private(set) var step: Int

    init(step: Int = 0) {
        self.step = max(step, 0)
    }

    mutating func moveNext(fieldCount: Int) {
        step = min(step + 1, max(fieldCount - 1, 0))
    }

    mutating func moveBack() {
        step = max(step - 1, 0)
    }
}

/// One question of the wizard. The raw value is the JSON name in `EquipmentWizardRequest`.
enum PhoneEquipmentWizardField: String, CaseIterable, Sendable {
    case method
    case batchVolume = "batch_volume_l"
    case kettleVolume = "kettle_volume_l"
    case efficiency = "efficiency_pct"
    case name

    var labelKey: String {
        switch self {
        case .method: "equipment.method"
        case .batchVolume: "equipment.batch_volume"
        case .kettleVolume: "equipment.kettle_volume"
        case .efficiency: "equipment.efficiency"
        case .name: "equipment.name"
        }
    }
}

/// Why an answer cannot be sent.
enum PhoneEquipmentWizardIssue: Equatable, Sendable {
    case required
    case notANumber
    case notOverZero(max: Int)
    case outOfRange(min: Int, max: Int)
    case tooLong(max: Int)

    func message(locale: KatalogLocale = .device) -> String {
        switch self {
        case .required:
            UiText.text("e29.error.required", locale: locale)
        case .notANumber:
            UiText.text("e29.error.number", locale: locale)
        case let .notOverZero(max):
            UiText.text("e29.error.over_zero", ["max": String(max)], locale: locale)
        case let .outOfRange(min, max):
            UiText.text("e29.error.range", ["min": String(min), "max": String(max)], locale: locale)
        case let .tooLong(max):
            UiText.text("e29.error.too_long", ["max": String(max)], locale: locale)
        }
    }
}

/// The input checks of the wizard. The limits are those of `EquipmentWizardRequest` in the
/// API contract; the server checks them again. No value is calculated here.
enum PhoneEquipmentWizardCheck {
    static let maxVolumeL = 10_000
    static let maxEfficiencyPct = 100
    static let maxNameLength = 200

    static func issue(_ field: PhoneEquipmentWizardField, value: String) -> PhoneEquipmentWizardIssue? {
        let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
        switch field {
        case .method:
            return IPadE29EquipmentMethod(rawValue: text) == nil ? .required : nil
        case .batchVolume, .kettleVolume:
            return volumeIssue(text)
        case .efficiency:
            return efficiencyIssue(text)
        case .name:
            return text.count > maxNameLength ? .tooLong(max: maxNameLength) : nil
        }
    }

    /// A typed volume or efficiency. A grouped number such as "1,000" is refused.
    static func number(_ text: String, locale: Locale = .current) -> Double? {
        DailyInput.amount(text, locale: locale)
    }

    /// The values of the `equipment_wizard` request. An empty optional answer is not sent.
    static func requestValues(_ answers: [PhoneEquipmentWizardField: String]) -> [String: String] {
        var values: [String: String] = [:]
        for (field, answer) in answers {
            let text = answer.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { continue }
            switch field {
            case .method, .name:
                values[field.rawValue] = text
            case .batchVolume, .kettleVolume, .efficiency:
                values[field.rawValue] = number(text).map { String($0) } ?? text
            }
        }
        return values
    }

    private static func volumeIssue(_ text: String) -> PhoneEquipmentWizardIssue? {
        if text.isEmpty { return .required }
        guard let value = number(text) else { return .notANumber }
        return value > 0 && value <= Double(maxVolumeL) ? nil : .notOverZero(max: maxVolumeL)
    }

    private static func efficiencyIssue(_ text: String) -> PhoneEquipmentWizardIssue? {
        if text.isEmpty { return nil }
        guard let value = number(text) else { return .notANumber }
        let range = 0 ... Double(maxEfficiencyPct)
        return range.contains(value) ? nil : .outOfRange(min: 0, max: maxEfficiencyPct)
    }
}

/// E60 "Devam et" (plan › Gezinme, rule 7): the half-finished wizard stays on this device until
/// the profile is created or the user deletes the draft. It holds only the typed answers.
struct PhoneEquipmentWizardDraft: Codable, Equatable, Sendable {
    let step: Int
    /// Answers by `PhoneEquipmentWizardField.rawValue`.
    let answers: [String: String]

    /// Questions plus the confirmation step.
    static var stepCount: Int { PhoneEquipmentWizardField.allCases.count + 1 }

    var stepNumber: Int { min(max(step, 0) + 1, Self.stepCount) }
}

/// One draft for each user, so that a shared device does not show another user's draft.
struct PhoneEquipmentDraftStore {
    var defaults: UserDefaults = .standard
    var userID: String? = DeviceSignedInUser().userID()

    private var key: String { "phone.equipment_wizard_draft.\(userID ?? "")" }

    func load() -> PhoneEquipmentWizardDraft? {
        guard let data = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(PhoneEquipmentWizardDraft.self, from: data)
    }

    func save(_ draft: PhoneEquipmentWizardDraft) {
        guard let data = try? JSONEncoder().encode(draft) else { return }
        defaults.set(data, forKey: key)
    }

    func clear() {
        defaults.removeObject(forKey: key)
    }
}

/// E29 on the iPhone with its own store. `onFinished` runs when the user closes the
/// screen after the profile is created; without it the screen goes back.
struct PhoneEquipmentWizardDestination: View {
    @State private var store: PhoneDeliveryStore
    private let onFinished: (() -> Void)?

    init(service: any PhoneDeliveryService, onFinished: (() -> Void)? = nil) {
        _store = State(initialValue: PhoneDeliveryStore(service: service))
        self.onFinished = onFinished
    }

    var body: some View {
        PhoneEquipmentWizardView(store: store, onFinished: onFinished)
    }
}

/// E29 (`pane-eqw`): one question per step, then a confirmation step. Only the finish button
/// of the confirmation step sends `equipment_wizard`.
struct PhoneEquipmentWizardView: View {
    let store: PhoneDeliveryStore
    var onFinished: (() -> Void)?

    @Environment(\.dismiss) private var dismiss
    @State private var wizard = PhoneEquipmentWizardState()
    @State private var answers: [PhoneEquipmentWizardField: String] = [
        .method: IPadE29EquipmentMethod.allGrain.rawValue,
    ]
    @State private var issue: PhoneEquipmentWizardIssue?
    @State private var isSending = false
    @State private var isCreated = false
    @State private var isRestored = false

    private let drafts = PhoneEquipmentDraftStore()
    private static let fields = PhoneEquipmentWizardField.allCases

    var body: some View {
        Form {
            if isCreated {
                createdSection
            } else if let field {
                questionSection(field)
                moveSection(field)
            } else {
                confirmSection
            }
        }
        .onAppear { restore() }
        .onChange(of: wizard) { keep() }
        .onChange(of: answers) { keep() }
        .newRetryDraft("equipment_wizard")
        .navigationTitle(UiText.text("e29.title"))
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier(PhoneDeliveryScreen.e29.accessibilityIdentifier)
    }

    private func restore() {
        guard !isRestored else { return }
        isRestored = true
        guard let draft = drafts.load() else { return }
        for (name, value) in draft.answers {
            guard let field = PhoneEquipmentWizardField(rawValue: name) else { continue }
            answers[field] = value
        }
        wizard = PhoneEquipmentWizardState(step: min(draft.step, Self.fields.count))
    }

    /// A wizard on the first question has nothing to keep.
    private func keep() {
        guard isRestored, !isCreated, wizard.step > 0 else { return }
        let values = Dictionary(uniqueKeysWithValues: answers.map { ($0.key.rawValue, $0.value) })
        drafts.save(PhoneEquipmentWizardDraft(step: wizard.step, answers: values))
    }

    /// The question of the current step; `nil` on the confirmation step.
    private var field: PhoneEquipmentWizardField? {
        Self.fields.indices.contains(wizard.step) ? Self.fields[wizard.step] : nil
    }

    private func answer(_ field: PhoneEquipmentWizardField) -> Binding<String> {
        Binding(
            get: { answers[field] ?? "" },
            set: {
                answers[field] = $0
                issue = nil
            }
        )
    }

    private func questionSection(_ field: PhoneEquipmentWizardField) -> some View {
        Section {
            if field == .method {
                Picker(UiText.text(field.labelKey), selection: answer(field)) {
                    ForEach(IPadE29EquipmentMethod.allCases) { method in
                        Text(UiText.text("equipment.\(method.rawValue)")).tag(method.rawValue)
                    }
                }
                .pickerStyle(.inline)
                .accessibilityIdentifier("phone.e29.field.\(field.rawValue)")
            } else {
                TextField(UiText.text(field.labelKey), text: answer(field))
                    .keyboardType(field == .name ? .default : .decimalPad)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("phone.e29.field.\(field.rawValue)")
            }
        } header: {
            Text(UiText.text(field.labelKey))
        } footer: {
            if let issue {
                Text(issue.message())
                    .foregroundStyle(DemlemeColor.red)
                    .accessibilityIdentifier("phone.e29.field_error")
            }
        }
    }

    private func moveSection(_ field: PhoneEquipmentWizardField) -> some View {
        Section {
            if wizard.step > 0 {
                backButton
            }
            Button(UiText.text("e29.next")) {
                issue = PhoneEquipmentWizardCheck.issue(field, value: answers[field] ?? "")
                if issue == nil {
                    wizard.moveNext(fieldCount: Self.fields.count + 1)
                }
            }
            .accessibilityIdentifier("phone.e29.action")
        }
    }

    private var backButton: some View {
        Button(UiText.text("e29.back")) {
            issue = nil
            wizard.moveBack()
        }
        .disabled(isSending)
        .accessibilityIdentifier("phone.e29.back")
    }

    @ViewBuilder
    private var confirmSection: some View {
        Section(UiText.text("e29.confirm.title")) {
            ForEach(Self.fields, id: \.self) { field in
                LabeledContent(UiText.text(field.labelKey), value: summary(field))
            }
        }
        .accessibilityIdentifier("phone.e29.confirm")
        if case let .failed(code) = store.phase {
            Section {
                Callout(tone: .error, title: UiText.text("e29.failed.title"), message: code)
                    .accessibilityIdentifier("phone.e29.error")
            }
        }
        Section {
            backButton
            Button(UiText.text("equipment.create")) {
                Task { await send() }
            }
            .disabled(isSending)
            .accessibilityIdentifier("phone.e29.finish")
        }
    }

    private var createdSection: some View {
        Section {
            Callout(tone: .success, title: UiText.text("equipment.created"))
                .accessibilityIdentifier("phone.e29.created")
            Button(UiText.text("equipment.close")) {
                if let onFinished {
                    onFinished()
                } else {
                    dismiss()
                }
            }
            .accessibilityIdentifier("phone.e29.close")
        }
    }

    private func summary(_ field: PhoneEquipmentWizardField) -> String {
        let value = (answers[field] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if field == .method { return UiText.text("equipment.\(value)") }
        return value.isEmpty ? "—" : value
    }

    private func send() async {
        guard !isSending else { return }
        isSending = true
        defer { isSending = false }
        isCreated = await store.perform(
            route: PhoneDeliveryRoute(screen: .e29),
            operation: "equipment_wizard",
            values: PhoneEquipmentWizardCheck.requestValues(answers)
        )
        if isCreated { drafts.clear() }
    }
}
