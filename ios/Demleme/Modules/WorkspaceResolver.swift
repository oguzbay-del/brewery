import Foundation

/// The current workspace and the caller's workspace-wide permission codes.
struct WorkspaceContext: Sendable, Equatable {
    let id: String
    let permissions: Set<String>
    /// `home` or `business`, as the server sends it.
    var mode = ""
    /// Landing screen key of the caller's role (`WorkspaceSummary.landing_screen`), or `nil`.
    /// The server picks it from the role. The app does not infer the role from permissions.
    var landingScreen: String?

    /// True when the caller's role opens the field (Saha) view in a Business workspace (#391).
    /// This selects the iPhone tab set only; the server still checks every permission.
    var opensFieldView: Bool {
        mode == "business" && landingScreen == "field"
    }
}

/// Finds the current workspace: the first workspace of `GET /v1/me/session` (same as the web).
/// The result is kept after the first success.
actor WorkspaceResolver {
    private let api: APIClient
    private var cached: WorkspaceContext?

    init(api: APIClient) {
        self.api = api
    }

    /// Returns `nil` when the user has no workspace yet.
    func context() async throws -> WorkspaceContext? {
        if let cached { return cached }
        let session = try await api.client.me_session_get(.init())
        guard case let .ok(ok) = session else { throw APIError.unexpected(status: 0) }
        guard let workspace = try ok.body.json.workspaces.first else { return nil }
        let context = WorkspaceContext(
            id: workspace.id,
            permissions: Set(workspace.permissions),
            mode: workspace.mode,
            landingScreen: workspace.landing_screen
        )
        cached = context
        return context
    }

    /// Returns `nil` when the user has no workspace yet.
    func workspaceID() async throws -> String? {
        try await context()?.id
    }
}
