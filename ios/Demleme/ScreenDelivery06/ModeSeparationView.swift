import SwiftUI

/// E58 (`pane-md`): Settings › Workspace › Mode. A change deletes nothing; the server hides the
/// Business screens in Home and shows them again after a change back.
struct ModeSeparationView: View {
    private static let businessFeatures = [
        "workspace_mode.feature_team",
        "workspace_mode.feature_approval",
        "workspace_mode.feature_production",
        "workspace_mode.feature_quality",
        "workspace_mode.feature_shifts",
        "workspace_mode.feature_compliance",
    ]

    @State private var store: ModeSeparationStore
    /// The mode that waits for the answer of the user.
    @State private var asked: WorkspaceMode?
    @State private var ceremonies = SystemSignInCeremonies()
    /// Runs after a change, so that the shell reads the modules again.
    private let onChanged: @MainActor () async -> Void

    init(store: ModeSeparationStore, onChanged: @escaping @MainActor () async -> Void = {}) {
        _store = State(initialValue: store)
        self.onChanged = onChanged
    }

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "workspace_mode.title", fallback: "Mode"),
            accessibilityID: "screen.e58"
        ) {
            content
        }
        .task {
            if case .loading = store.phase { await store.load() }
        }
        .confirmationDialog(
            asked.map { UiText.text("workspace_mode.confirm_\($0.rawValue)") } ?? "",
            isPresented: Binding(
                get: { asked != nil },
                set: { if !$0 { asked = nil } }
            ),
            titleVisibility: .visible,
            presenting: asked
        ) { mode in
            Button(UiText.text("workspace_mode.switch_\(mode.rawValue)")) { change(to: mode) }
            Button(UiText.text("workspace_mode.cancel"), role: .cancel) {}
        } message: { mode in
            Text(explanation(of: mode))
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            ProgressView(UiText.text("workspace_mode.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .empty, .failed:
            Callout(
                tone: .error,
                title: UiText.text("workspace_mode.failure"),
                action: CalloutAction(title: UiText.text("workspace_mode.retry")) {
                    Task { await store.load() }
                }
            )
            .accessibilityIdentifier("e58.failed")
        case let .ready(snapshot):
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                    modeSection(snapshot)
                    result
                    businessSection
                    Callout(tone: .info, title: UiText.text("workspace_mode.retention"))
                }
            }
        }
    }

    @ViewBuilder
    private func modeSection(_ snapshot: WorkspaceModeSnapshot) -> some View {
        // The picker shows the server value. A tap asks first and does not move the selection.
        Picker(UiText.text("workspace_mode.label"), selection: Binding(
            get: { snapshot.mode },
            set: { if $0 != snapshot.mode { asked = $0 } }
        )) {
            ForEach(WorkspaceMode.allCases, id: \.self) { mode in
                Text(UiText.text("workspace_mode.\(mode.rawValue)")).tag(mode)
            }
        }
        .pickerStyle(.segmented)
        .disabled(!snapshot.canChange || store.isSaving)
        .accessibilityIdentifier("e58.mode")
        if !snapshot.canChange {
            Text(UiText.text("workspace_mode.read_only"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    @ViewBuilder
    private var result: some View {
        if store.isSaving {
            ProgressView(UiText.text("workspace_mode.saving"))
        } else if let failure = store.failure {
            Callout(tone: .error, title: Self.text(of: failure))
                .accessibilityIdentifier("e58.error")
        } else if let mode = store.changedTo {
            Callout(tone: .success, title: UiText.text("workspace_mode.done_\(mode.rawValue)"))
                .accessibilityIdentifier("e58.done")
        }
    }

    private var businessSection: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(UiText.text("workspace_mode.business_only"))
                .font(.headline)
                .accessibilityAddTraits(.isHeader)
            ForEach(Self.businessFeatures, id: \.self) { key in
                Label(UiText.text(key), systemImage: "building.2")
                    .foregroundStyle(DemlemeColor.label2)
                    .padding(.vertical, DemlemeMetric.space1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DemlemeMetric.space3)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }

    private func change(to mode: WorkspaceMode) {
        Task {
            let changed = await store.change(to: mode) { try await ceremonies.assertPasskey($0) }
            if changed { await onChanged() }
        }
    }

    private func explanation(of mode: WorkspaceMode) -> String {
        var parts = [UiText.text("workspace_mode.explain_\(mode.rawValue)")]
        if mode == .home, let snapshot = store.snapshot {
            if snapshot.otherMembers > 0 {
                parts.append(Self.text("workspace_mode.members", count: snapshot.otherMembers))
            }
            if snapshot.sharedDevices > 0 {
                parts.append(Self.text("workspace_mode.devices", count: snapshot.sharedDevices))
            }
        }
        return parts.joined(separator: "\n\n")
    }

    private static func text(_ key: String, count: Int) -> String {
        UiText.text(key).replacingOccurrences(of: "{count}", with: count.formatted())
    }

    private static func text(of failure: ModeChangeFailure) -> String {
        switch failure {
        case .stepUpRequired: UiText.text("workspace_mode.step_up")
        case .stale: UiText.text("workspace_mode.stale")
        case .forbidden: UiText.text("workspace_mode.forbidden")
        case .other: UiText.text("workspace_mode.error")
        }
    }
}

#if DEBUG
/// Fixed service for the preview.
private struct PreviewModeSeparationService: ModeSeparationService {
    func load() async throws -> WorkspaceModeSnapshot {
        WorkspaceModeSnapshot(mode: .business, otherMembers: 3, sharedDevices: 1, version: 7, canChange: true)
    }

    func change(to mode: WorkspaceMode, version: Int64) async throws -> WorkspaceModeSnapshot {
        WorkspaceModeSnapshot(mode: mode, otherMembers: 3, sharedDevices: 1, version: version + 1, canChange: true)
    }

    func startStepUp() async throws -> PasskeyCeremony { throw ModeSeparationServiceError.noWorkspace }
    func finishStepUp(challengeID _: String, answer _: PasskeyAssertionAnswer) async throws {}
}

#Preview("E58 · Mode") {
    NavigationStack {
        ModeSeparationView(store: ModeSeparationStore(service: PreviewModeSeparationService()))
    }
}
#endif
