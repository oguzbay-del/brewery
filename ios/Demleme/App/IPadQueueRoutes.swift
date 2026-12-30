import SwiftUI

/// What a permission gate shows.
enum IPadRouteGate: Equatable, Sendable {
    case allowed
    case denied
    case businessOnly

    /// The gate of a route for the caller. A screen that only needs a view has `permission` `nil`.
    /// This is a user interface rule only; the server checks every permission.
    static func gate(
        for context: WorkspaceContext,
        permission: String? = nil,
        businessOnly: Bool = false
    ) -> IPadRouteGate {
        if businessOnly, context.mode != "business" { return .businessOnly }
        if let permission, !context.permissions.contains(permission) { return .denied }
        return .allowed
    }
}

/// Reads the workspace context once, then shows the screen of a route.
struct IPadWorkspaceGate<Content: View>: View {
    private let workspace: WorkspaceResolver
    private let content: (WorkspaceContext) -> Content

    @State private var context: WorkspaceContext?
    @State private var failed = false

    init(workspace: WorkspaceResolver, @ViewBuilder content: @escaping (WorkspaceContext) -> Content) {
        self.workspace = workspace
        self.content = content
    }

    var body: some View {
        Group {
            if let context {
                content(context)
            } else if failed {
                StateView(
                    kind: .error,
                    title: UiText.text("ipad_route.load_error"),
                    actionTitle: UiText.text("ipad_route.retry"),
                    action: { Task { await load() } }
                )
                .accessibilityIdentifier("ipad_route.gate.failed")
            } else {
                ProgressView(UiText.text("daily.loading"))
            }
        }
        .task { await load() }
    }

    private func load() async {
        failed = false
        do {
            context = try await workspace.context()
            failed = context == nil
        } catch {
            failed = !(error is CancellationError)
        }
    }
}

/// The state of a route that the caller's role or mode does not allow.
struct IPadRouteBlockedView: View {
    let gate: IPadRouteGate

    var body: some View {
        StateView(
            kind: .permission,
            title: UiText.text("ipad_route.permission_title"),
            message: gate == .businessOnly
                ? UiText.text("ipad_route.business_only")
                : UiText.text("ipad_route.permission_message")
        )
        .accessibilityIdentifier("ipad_route.blocked")
    }
}

/// E53 (`pane-wr`): the water report entry. A save needs `settings.equipment`.
struct IPadE53Route: View {
    static let writePermission = "settings.equipment"

    let api: APIClient
    let workspace: WorkspaceResolver

    var body: some View {
        IPadWorkspaceGate(workspace: workspace) { context in
            IPadE53Screen(
                api: api,
                workspace: workspace,
                canWrite: context.permissions.contains(Self.writePermission)
            )
        }
    }
}

private struct IPadE53Screen: View {
    @State private var store: WaterReportStore

    init(api: APIClient, workspace: WorkspaceResolver, canWrite: Bool) {
        let service = LiveWaterReportService(api: api, workspace: workspace)
        _store = State(initialValue: WaterReportStore(draft: .blank, canWrite: canWrite, service: service))
    }

    var body: some View {
        WaterReportView(store: store)
    }
}

/// E56 (`pane-dz`): the Today layout of the caller. Dashboard views are a Business mode feature.
/// Personal views need no permission code.
struct IPadE56Route: View {
    let api: APIClient
    let workspace: WorkspaceResolver

    var body: some View {
        IPadWorkspaceGate(workspace: workspace) { context in
            let gate = IPadRouteGate.gate(for: context, businessOnly: true)
            if gate == .allowed {
                IPadE56Screen(api: api, workspace: workspace)
            } else {
                IPadRouteBlockedView(gate: gate)
            }
        }
    }
}

private struct IPadE56Screen: View {
    @State private var store: TodayLayoutStore

    init(api: APIClient, workspace: WorkspaceResolver) {
        let service = LiveTodayLayoutService(api: api, workspace: workspace)
        _store = State(initialValue: TodayLayoutStore(service: service))
    }

    var body: some View {
        TodayLayoutScreen(store: store)
    }
}

/// E54 (`pane-cl`): equipment calibration. The proposal and the profile write need
/// `settings.equipment`.
struct IPadE54Route: View {
    static let permission = "settings.equipment"

    let api: APIClient
    let workspace: WorkspaceResolver

    var body: some View {
        IPadWorkspaceGate(workspace: workspace) { context in
            let gate = IPadRouteGate.gate(for: context, permission: Self.permission)
            if gate == .allowed {
                CalibrationEntryView(api: api, workspace: workspace)
            } else {
                IPadRouteBlockedView(gate: gate)
            }
        }
    }
}

/// E14: the import of a recipe file. The import operations need `recipe.edit`.
struct IPadE14Route: View {
    static let permission = "recipe.edit"

    let api: APIClient
    let workspace: WorkspaceResolver

    var body: some View {
        IPadWorkspaceGate(workspace: workspace) { context in
            let gate = IPadRouteGate.gate(for: context, permission: Self.permission)
            if gate == .allowed {
                IPadE14ImportMatchView(
                    service: LiveIPadE14ImportMatchService(api: api, workspace: workspace),
                    importID: nil
                )
            } else {
                IPadRouteBlockedView(gate: gate)
            }
        }
    }
}
