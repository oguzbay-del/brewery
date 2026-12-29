import SwiftUI

struct WaterReportDraft: Sendable, Equatable {
    var profileName: String
    var ions: [DeliveryEditableField]
    var reportDate: String
    var documentLabel: String?
    var serverAnalysis: String?
    var reminder: String?

    var canSave: Bool {
        !profileName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

extension WaterReportDraft {
    static let empty = WaterReportDraft(
        profileName: "",
        ions: [],
        reportDate: "",
        documentLabel: nil,
        serverAnalysis: nil,
        reminder: nil
    )

    /// The entry form of a new report: one field for each value that the server keeps.
    static let blank: WaterReportDraft = {
        var draft = empty
        draft.ions = [
            ionField("ca", "water_profiles.calcium", "Calcium", unit: "mg/L"),
            ionField("mg", "water_profiles.magnesium", "Magnesium", unit: "mg/L"),
            ionField("na", "water_profiles.sodium", "Sodium", unit: "mg/L"),
            ionField("so4", "water_profiles.sulfate", "Sulfate", unit: "mg/L"),
            ionField("cl", "water_profiles.chloride", "Chloride", unit: "mg/L"),
            ionField("hco3", "water_profiles.bicarbonate", "Bicarbonate", unit: "mg/L"),
            ionField("ph", "water_profiles.ph", "pH", unit: nil),
        ]
        return draft
    }()

    private static func ionField(
        _ id: String,
        _ key: String,
        _ fallback: String,
        unit: String?
    ) -> DeliveryEditableField {
        DeliveryEditableField(id: id, label: DeliveryText(key: key, fallback: fallback), value: "", unit: unit)
    }
}

struct WaterReportView: View {
    @Binding private var draft: WaterReportDraft
    private let canWrite: Bool
    private let copy: Copy
    private let saveAction: () -> Void
    private let store: WaterReportStore?

    struct Copy: Sendable {
        let title = DeliveryText(key: "water.report.title", fallback: "Water analysis report")
        let profile = DeliveryText(key: "water.report.profile", fallback: "Source water profile")
        let ions = DeliveryText(key: "water.report.ions", fallback: "Report values")
        let date = DeliveryText(key: "water.report.date", fallback: "Report date")
        let document = DeliveryText(key: "water.report.document", fallback: "Report document")
        let serverSummary = DeliveryText(key: "water.report.server_summary", fallback: "Server analysis")
        let reminder = DeliveryText(key: "water.report.reminder", fallback: "Reminder")
        let save = DeliveryText(key: "water.report.save", fallback: "Save")
        let saving = DeliveryText(key: "water.report.saving", fallback: "Saving…")
        let error = DeliveryText(key: "water.report.error", fallback: "Could not save the water report.")
        let readOnly = DeliveryText(
            key: "water.report.read_only",
            fallback: "The server granted read-only access. Report values cannot be saved."
        )
    }

    init(
        draft: Binding<WaterReportDraft>,
        canWrite: Bool,
        copy: Copy = .init(),
        save: @escaping () -> Void
    ) {
        self._draft = draft
        self.canWrite = canWrite
        self.copy = copy
        self.saveAction = save
        self.store = nil
    }

    init(store: WaterReportStore, copy: Copy = .init()) {
        self._draft = .constant(.empty)
        self.canWrite = false
        self.copy = copy
        self.saveAction = {}
        self.store = store
    }

    var body: some View {
        if let store {
            WaterReportStoreForm(store: store, copy: copy)
        } else {
            WaterReportForm(
                draft: $draft,
                canWrite: canWrite,
                copy: copy,
                save: saveAction,
                status: nil
            )
        }
    }
}

private struct WaterReportStoreForm: View {
    @Bindable var store: WaterReportStore
    let copy: WaterReportView.Copy

    var body: some View {
        WaterReportForm(
            draft: $store.draft,
            canWrite: store.canWrite,
            copy: copy,
            save: { store.requestSave() },
            status: store.state
        )
        .newRetryDraft("water_profiles_create")
    }
}

private struct WaterReportForm: View {
    @Binding var draft: WaterReportDraft
    let canWrite: Bool
    let copy: WaterReportView.Copy
    let save: () -> Void
    let status: DeliveryScreenState<WaterProfileSnapshot>?

    private var isSaving: Bool {
        if case .loading? = status { return true }
        return false
    }

    private var snapshot: WaterProfileSnapshot? {
        if case let .ready(value)? = status { return value }
        return nil
    }

    private var didFail: Bool {
        if case .failed? = status { return true }
        return false
    }

    private var failedRequestID: String? {
        if case let .failed(requestID)? = status { return requestID }
        return nil
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e53") {
            Form {
                Section(copy.profile.localized()) {
                    TextField(copy.profile.localized(), text: $draft.profileName)
                        .accessibilityIdentifier("e53.profile_name")
                }
                Section(copy.ions.localized()) {
                    DeliveryEditGrid(fields: $draft.ions)
                }
                Section {
                    if !draft.reportDate.isEmpty {
                        LabeledContent(copy.date.localized(), value: draft.reportDate)
                    }
                    if let documentLabel = draft.documentLabel {
                        LabeledContent(copy.document.localized(), value: documentLabel)
                    }
                    if let reminder = snapshot?.reminder ?? draft.reminder {
                        LabeledContent(copy.reminder.localized(), value: reminder)
                    }
                }
                if let serverAnalysis = snapshot?.serverAnalysis ?? draft.serverAnalysis {
                    Section(copy.serverSummary.localized()) {
                        Callout(tone: .info, title: serverAnalysis)
                            .accessibilityIdentifier("e53.server_analysis")
                    }
                }
                if !canWrite {
                    Section {
                        Callout(tone: .warning, title: copy.readOnly.localized())
                    }
                }
                if didFail {
                    Section {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                            Callout(tone: .warning, title: copy.error.localized())
                            if let requestID = failedRequestID {
                                Text(requestID)
                                    .font(.caption)
                                    .textSelection(.enabled)
                                    .accessibilityIdentifier("e53.request_id")
                            }
                        }
                    }
                }
                Section {
                    Button(copy.save.localized(), action: save)
                        .buttonStyle(.gristoraPrimary)
                        .disabled(!canWrite || !draft.canSave || isSaving)
                        .accessibilityIdentifier("e53.save")
                    if isSaving {
                        HStack(spacing: DemlemeMetric.space2) {
                            ProgressView(UiText.text("daily.loading"))
                            Text(copy.saving.localized())
                                .foregroundStyle(DemlemeColor.label2)
                        }
                        .accessibilityIdentifier("e53.saving")
                    }
                }
            }
            .scrollContentBackground(.hidden)
        }
    }
}

#if DEBUG
#Preview("E53 · light") {
    @Previewable @State var draft = WaterReportDraft(
        profileName: "Istanbul supply",
        ions: [
            DeliveryEditableField(
                id: "ca",
                label: DeliveryText(key: "water.calcium_ppm", fallback: "Calcium"),
                value: "38",
                unit: "mg/L"
            ),
            DeliveryEditableField(
                id: "mg",
                label: DeliveryText(key: "water.magnesium_ppm", fallback: "Magnesium"),
                value: "8",
                unit: "mg/L"
            ),
            DeliveryEditableField(
                id: "ph",
                label: DeliveryText(key: "water.ph", fallback: "Water pH"),
                value: "7.6"
            ),
        ],
        reportDate: "September 2026",
        documentLabel: "Water report.pdf",
        serverAnalysis: "Server ion-balance result: consistent",
        reminder: "6 months"
    )
    NavigationStack {
        WaterReportView(draft: $draft, canWrite: true, copy: .init()) {}
    }
}

#Preview("E53 · dark, high contrast") {
    @Previewable @State var draft = WaterReportDraft(
        profileName: "A long municipal source profile name",
        ions: [],
        reportDate: "September 2026",
        documentLabel: nil,
        serverAnalysis: nil,
        reminder: nil
    )
    NavigationStack {
        WaterReportView(draft: $draft, canWrite: false, copy: .init()) {}
    }
    .preferredColorScheme(.dark)
}

private struct PreviewWaterReportService: WaterReportServing {
    func create(_ input: WaterProfileInput) async throws -> WaterProfileSnapshot { Self.snapshot }
    func update(id: String, input: WaterProfileInput) async throws -> WaterProfileSnapshot { Self.snapshot }

    static let snapshot = WaterProfileSnapshot(
        id: "preview",
        name: "Istanbul supply",
        reportDate: "September 2026",
        ions: [],
        serverAnalysis: "Server ion-balance result: consistent",
        reminder: "6 months",
        documentLabel: "Water report.pdf"
    )
}

#Preview("E53 · store driven") {
    @Previewable @State var store = WaterReportStore(
        draft: WaterReportDraft(
            profileName: "Istanbul supply",
            ions: [
                DeliveryEditableField(
                    id: "ca",
                    label: DeliveryText(key: "water.calcium_ppm", fallback: "Calcium"),
                    value: "38",
                    unit: "mg/L"
                )
            ],
            reportDate: "September 2026",
            documentLabel: "Water report.pdf",
            serverAnalysis: nil,
            reminder: nil
        ),
        canWrite: true,
        service: PreviewWaterReportService()
    )
    NavigationStack {
        WaterReportView(store: store)
    }
}
#endif
