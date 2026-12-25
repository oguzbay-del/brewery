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
/// The result is kept after the first success, until `reset()`.
actor WorkspaceResolver {
    private let api: APIClient
    private var cached: WorkspaceContext?
    /// Changes at each reset, so that a late answer for the previous user is not kept.
    private var epoch = 0
    private let users: any SignedInUserStore
    /// The only workspace that this device can use (shared device mode), or `nil`.
    private let fixedWorkspaceID: @Sendable () -> String?

    init(
        api: APIClient,
        users: any SignedInUserStore = DeviceSignedInUser(),
        fixedWorkspaceID: @escaping @Sendable () -> String? = { nil }
    ) {
        self.api = api
        self.users = users
        self.fixedWorkspaceID = fixedWorkspaceID
    }

    /// Forgets the workspace of the previous user. Call it when the signed-in user changes.
    func reset() {
        epoch += 1
        cached = nil
    }

    /// Returns `nil` when the user has no workspace yet. `useCache: false` reads the session again.
    func context(useCache: Bool = true) async throws -> WorkspaceContext? {
        if useCache, let cached { return cached }
        let startEpoch = epoch
        let session = try await api.client.me_session_get(.init())
        guard case let .ok(ok) = session else { throw APIError.unexpected(status: 0) }
        let answer = try ok.body.json
        if startEpoch == epoch { users.save(answer.user.id) }
        let fixedID = fixedWorkspaceID()
        guard let workspace = answer.workspaces.first(where: { fixedID == nil || $0.id == fixedID }) else {
            return nil
        }
        let context = WorkspaceContext(
            id: workspace.id,
            permissions: Set(workspace.permissions),
            mode: workspace.mode,
            landingScreen: workspace.landing_screen
        )
        if startEpoch == epoch { cached = context }
        return context
    }

    /// Returns `nil` when the user has no workspace yet.
    func workspaceID() async throws -> String? {
        try await context()?.id
    }

    /// Creates a workspace with `POST /v1/workspaces` (T3.7) and makes it the current workspace.
    ///
    /// The create response has no permissions, so the resolver reads `GET /v1/me/session` again
    /// and keeps the entry of the new workspace. The server checks every value.
    func create(_ request: WorkspaceCreateInput) async throws -> WorkspaceContext {
        let startEpoch = epoch
        let output = try await api.client.workspaces_create(
            .init(
                body: .json(
                    .init(
                        country: request.country,
                        mode: request.mode.rawValue,
                        name: request.name,
                        region: request.region.rawValue,
                        time_zone: request.timeZone
                    )
                )
            )
        )
        guard case let .created(created) = output else { throw APIError.unexpected(status: 0) }
        let createdID = try created.body.json.id
        cached = nil
        let session = try await api.client.me_session_get(.init())
        guard case let .ok(ok) = session else { throw APIError.unexpected(status: 0) }
        let workspaces = try ok.body.json.workspaces
        guard let workspace = workspaces.first(where: { $0.id == createdID }) ?? workspaces.first else {
            throw APIError.unexpected(status: 0)
        }
        let context = WorkspaceContext(
            id: workspace.id,
            permissions: Set(workspace.permissions),
            mode: workspace.mode,
            landingScreen: workspace.landing_screen
        )
        if startEpoch == epoch { cached = context }
        return context
    }
}

/// The values of a new workspace (`WorkspaceCreateRequest`). The server validates them.
struct WorkspaceCreateInput: Sendable, Equatable {
    enum Mode: String, CaseIterable, Sendable {
        case home
        case business
    }

    /// Data region of the workspace.
    enum Region: String, CaseIterable, Sendable {
        case us
        case uk
    }

    var name: String
    var mode: Mode
    var region: Region
    /// ISO 3166-1 alpha-2 code, upper case.
    var country: String
    /// IANA time zone name.
    var timeZone: String
}
