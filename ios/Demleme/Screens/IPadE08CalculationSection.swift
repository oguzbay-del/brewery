import Observation
import SwiftUI

/// The calculation values of the workspace (`settings_get`). No formula is here: the calculation
/// service has the default of each empty value.
struct CalculationSettings: Equatable, Sendable {
    let version: Int
    /// Only the calculation keys. A missing key uses the default.
    let values: [String: RecordValue]

    static let models = ["tinseth", "rager", "garetz"]
    static let modelKey = "ibu_equation"
    static let flagKeys = ["hop_type_adj", "mash_fg_adjust"]
    static let bitternessKeys = [
        modelKey, "hop_type_adj", "hop_leaf_adj_pct", "hop_plug_adj_pct", "hop_pellet_adj_pct",
        "hop_first_wort_adj_pct", "hop_mash_adj_pct",
    ]
    static let mashKeys = [
        "mash_fg_adjust", "mash_fg_adj_temp_c", "mash_fg_adj_slope_pct_per_c", "steep_efficiency_pct",
    ]

    /// Reads the answer of `settings_get` and `settings_update`.
    init(_ record: [String: Any]) throws {
        guard let settings = record["settings"] as? [String: Any],
              let version = (record["version"] as? NSNumber)?.intValue
        else { throw PhoneLiveAdapterError.unreadableResponse }
        var values: [String: RecordValue] = [:]
        for key in Self.bitternessKeys + Self.mashKeys {
            if key == Self.modelKey {
                values[key] = (settings[key] as? String).map { RecordValue.text($0) }
            } else if Self.flagKeys.contains(key) {
                values[key] = (settings[key] as? Bool).map { RecordValue.flag($0) }
            } else {
                values[key] = (settings[key] as? NSNumber).map { RecordValue.number($0.doubleValue) }
            }
        }
        self.version = version
        self.values = values
    }

    func fields(_ keys: [String]) -> [RecordField] {
        keys.map { field($0) }
    }

    private func field(_ key: String) -> RecordField {
        let label = RecordText.text("calculation.\(key)")
        let empty = RecordChoice(id: "", title: RecordText.text("calculation.default"))
        if key == Self.modelKey {
            // The names of the models are the same in all languages.
            let models = Self.models.map { RecordChoice(id: $0, title: $0.capitalized) }
            var current = ""
            if case let .text(model)? = values[key] { current = model }
            return .choice(key, label, current, [empty] + models)
        }
        if Self.flagKeys.contains(key) {
            let choices = [
                empty,
                RecordChoice(id: "true", title: RecordText.text("calculation.on")),
                RecordChoice(id: "false", title: RecordText.text("calculation.off")),
            ]
            var current = ""
            if case let .flag(isOn)? = values[key] { current = isOn ? "true" : "false" }
            return .choice(key, label, current, choices)
        }
        var current: Double?
        if case let .number(number)? = values[key] { current = number }
        return .number(key, label, current, empty: .null)
    }

    /// The patch of the changed fields. The on and off choices are booleans in the contract.
    static func patch(_ changes: [String: RecordValue]) -> [String: RecordValue] {
        var result = changes
        for key in flagKeys {
            if case let .text(choice)? = changes[key] { result[key] = .flag(choice == "true") }
        }
        return result
    }
}

protocol CalculationSettingsService: Sendable {
    func canManage() async -> Bool
    func settings() async throws -> CalculationSettings
    func update(_ fields: [String: RecordValue], version: Int) async throws
}

struct LiveCalculationSettingsService: CalculationSettingsService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func canManage() async -> Bool {
        await RecordEditor.allows("workspace.manage", in: workspace)
    }

    func settings() async throws -> CalculationSettings {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.settings_get(.init(path: .init(workspace_id: workspaceID)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try CalculationSettings(PhoneLiveRead.object(data))
    }

    /// `settings_update`, a merge patch with `If-Match`.
    func update(_ fields: [String: RecordValue], version: Int) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = try RecordPatch.data(fields)
        let api = api
        try await APIClient.withBody(body, ifMatch: RecordPatch.etag(version)) {
            let output = try await api.client.settings_update(
                .init(
                    path: .init(workspace_id: workspaceID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

/// The form values of the calculation settings. The preferences form owns it, because a row of a
/// form can disappear while the user scrolls.
@MainActor
@Observable
final class CalculationSettingsStore {
    var bitterness = RecordDraft([])
    var mash = RecordDraft([])
    private(set) var canManage = false
    private(set) var isSaved = false
    let loader = RecordLoader<CalculationSettings>()
    let writer = RecordWriter()

    @ObservationIgnored private let service: any CalculationSettingsService

    init(service: any CalculationSettingsService) {
        self.service = service
    }

    /// `nil` while a changed field has no usable value.
    var changes: [String: RecordValue]? {
        guard let first = bitterness.changes, let second = mash.changes else { return nil }
        return first.merging(second) { _, new in new }
    }

    func load() async {
        let service = service
        canManage = await service.canManage()
        await loader.run { try await service.settings() }
        guard case let .ready(settings) = loader.load else { return }
        bitterness = RecordDraft(settings.fields(CalculationSettings.bitternessKeys))
        mash = RecordDraft(settings.fields(CalculationSettings.mashKeys))
    }

    func save() async {
        guard case let .ready(settings) = loader.load, let changes, !changes.isEmpty else { return }
        let service = service
        let patch = CalculationSettings.patch(changes)
        isSaved = await writer.run { try await service.update(patch, version: settings.version) }
        // After a version conflict the form shows the current values; the user chooses again.
        if isSaved || writer.failure?.status == 412 { await load() }
    }
}

/// E08 on the iPad: the calculation values of the workspace, a part of the preferences form.
struct IPadE08CalculationSection: View {
    @Bindable var store: CalculationSettingsStore

    var body: some View {
        Group {
            Section {
                state
            } header: {
                Text(RecordText.text("calculation.title"))
            } footer: {
                Text(RecordText.text("calculation.description"))
            }
            if case .ready = store.loader.load {
                fields(RecordText.text("calculation.bitterness"), draft: $store.bitterness)
                fields(RecordText.text("calculation.mash"), draft: $store.mash)
                saveSection
            }
        }
    }

    @ViewBuilder
    private var state: some View {
        switch store.loader.load {
        case .loading:
            ProgressView(UiText.text("daily.loading"))
        case .denied:
            Callout(tone: .error, title: UiText.text("daily.denied"))
        case .failed:
            Callout(
                tone: .error,
                title: RecordText.text("calculation.load_error"),
                action: CalloutAction(title: UiText.text("daily.retry")) {
                    Task { await store.load() }
                }
            )
        case .ready:
            Text(RecordText.text(store.canManage ? "calculation.empty_hint" : "calculation.read_only"))
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    private func fields(_ title: String, draft: Binding<RecordDraft>) -> some View {
        Section(title) {
            ForEach(draft.fields) { $field in
                RecordFieldRow(field: $field)
            }
        }
        .disabled(!store.canManage || store.writer.isSaving)
    }

    private var saveSection: some View {
        Section {
            if let failure = store.writer.failure {
                Callout(
                    tone: .error,
                    title: failure.status == 412
                        ? UiText.text("unit_settings.changed_elsewhere")
                        : RecordFailureText.saving(failure)
                )
            } else if store.isSaved, store.changes?.isEmpty == true {
                Callout(tone: .success, title: UiText.text("unit_settings.saved"))
            }
            if store.canManage {
                Button(RecordText.text("calculation.save")) {
                    Task { await store.save() }
                }
                .disabled(store.writer.isSaving || store.changes?.isEmpty != false)
                .accessibilityIdentifier("e08.calculation.save")
            }
        }
    }
}
