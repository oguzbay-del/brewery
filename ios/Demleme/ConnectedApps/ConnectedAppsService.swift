import Foundation

/// A connected app: a client the user gave access to their workspace (ADR-0015).
struct ConnectedApp: Sendable, Equatable, Identifiable {
    /// Grant id (`DELETE /v1/me/connected-apps/{grant_id}`).
    let id: UUID
    /// `client_id` text; may be a URL or a registered id.
    let clientId: String
    /// Name from the client metadata document.
    let clientName: String
    let workspaceId: UUID
    let workspaceName: String
    /// Granted scopes, as the server reports them.
    let scopes: [String]
    /// The resource: the MCP address or the open API address.
    let resource: String
    /// `null` when the client has not used a token yet.
    let lastUsedAt: Date?
    let createdAt: Date
}

/// `GET /v1/me/connected-apps`, `DELETE /v1/me/connected-apps/{grant_id}`,
/// `DELETE /v1/me/connected-apps`.
protocol ConnectedAppsService: Sendable {
    func list() async throws -> [ConnectedApp]
    func revoke(grantID: UUID) async throws
    func clearAll() async throws
}

/// Problems the connected apps service can have that are not an `APIError`.
enum ConnectedAppsServiceError: Error, Sendable, Equatable {
    case unreadableResponse
}

/// Stand-in used when the app has no valid API configuration.
struct UnavailableConnectedAppsService: ConnectedAppsService {
    let error: any Error

    func list() async throws -> [ConnectedApp] { throw error }
    func revoke(grantID _: UUID) async throws { throw error }
    func clearAll() async throws { throw error }
}

#if DEBUG
/// Fixed data for previews and UI tests. A single `failure`, when set, is thrown from every
/// call so previews can show the load failure without a real network.
struct FixtureConnectedAppsService: ConnectedAppsService {
    var apps: [ConnectedApp]
    var failure: (any Error)?

    init(apps: [ConnectedApp] = [], failure: (any Error)? = nil) {
        self.apps = apps
        self.failure = failure
    }

    func list() async throws -> [ConnectedApp] {
        if let failure { throw failure }
        return apps
    }

    func revoke(grantID _: UUID) async throws {
        if let failure { throw failure }
    }

    func clearAll() async throws {
        if let failure { throw failure }
    }
}
#endif
