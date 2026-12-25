import Foundation

/// Live API objects that the app shell gives to its screens.
///
/// The app makes one value at launch. It is `nil` when the API base URL is not configured
/// or when a UI test uses fixture services. A screen without it shows the unavailable state.
struct AppLive: Sendable {
    let api: APIClient
    /// One resolver for all screens, so the app reads `GET /v1/me/session` once.
    let workspace: WorkspaceResolver
    /// One sender of the App Store transactions, so one transaction is sent one time.
    let subscriptionSync: SubscriptionSync
    /// Shared device mode (E40). `nil` on the iPhone and in UI test fixtures.
    let sharedDevice: SharedDeviceMode?

    init(api: APIClient, workspace: WorkspaceResolver, sharedDevice: SharedDeviceMode? = nil) {
        self.api = api
        self.workspace = workspace
        self.sharedDevice = sharedDevice
        subscriptionSync = SubscriptionSync(
            gateway: StoreKitGateway(),
            server: LiveSubscriptionServer(client: api.client)
        )
    }
}

/// The services that `DemlemeApp` makes at launch.
struct AppServices {
    let modules: any ModulesService
    let scan: any ScanService
    let live: AppLive?
}

extension AppLive {
    /// E35 (`pane-sub`) on the iPhone: `subscription_get` for the current workspace.
    /// A user without a workspace gets the `404` state of the screen.
    var subscriptionLoad: PhoneSubscriptionLoad {
        let api = api
        let workspace = workspace
        return {
            guard let workspaceID = try await workspace.workspaceID() else {
                throw PhoneSubscriptionError.notFound
            }
            return try await PhoneSubscriptionLoader.server(workspaceID: workspaceID, client: api.client)()
        }
    }

    /// The subscription screen of the iPhone and the iPad (StoreKit 2).
    @MainActor
    func makeSubscriptionStore() -> SubscriptionStore {
        let workspace = workspace
        return SubscriptionStore(
            productIDs: SubscriptionConfiguration.productIDs(),
            gateway: StoreKitGateway(),
            sync: subscriptionSync,
            loadSummary: subscriptionLoad,
            loadWorkspace: { try await workspace.context(useCache: false) }
        )
    }

    /// E57 (`pane-nt`) on the iPhone: `notificationpreference_get` for the current workspace.
    /// A user without a workspace gets the `noWorkspace` state of the screen.
    var notificationPreferencesLoad: @Sendable () async throws -> PhoneNotificationPreferences {
        let api = api
        let workspace = workspace
        return {
            guard let workspaceID = try await workspace.workspaceID() else {
                throw ProductScreenServiceError.noWorkspace
            }
            return try await NotificationPreferencesAPI.load(
                workspaceID: workspaceID,
                client: api.client
            )
        }
    }

    /// E57 (`pane-nt`) on the iPhone: `notificationpreference_put` for the current workspace.
    var notificationPreferencesSave: @Sendable (PhoneNotificationPreferencesBody) async throws -> Void {
        let api = api
        let workspace = workspace
        return { body in
            guard let workspaceID = try await workspace.workspaceID() else {
                throw ProductScreenServiceError.noWorkspace
            }
            try await NotificationPreferencesAPI.save(
                workspaceID: workspaceID,
                body: body,
                client: api.client
            )
        }
    }
}

/// Live calls of the E57 (`pane-nt`) notification preference screen.
///
/// The read decodes the captured body with a plain `JSONDecoder` because
/// `PhoneNotificationPreferences` declares its own `CodingKeys`.
enum NotificationPreferencesAPI {
    /// `notificationpreference_get` for one workspace.
    static func load(
        workspaceID: String,
        client: Client
    ) async throws -> PhoneNotificationPreferences {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await client.notificationpreference_get(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw NotificationPreferencesAPIError.unexpectedResponse
        }
        return try JSONDecoder().decode(PhoneNotificationPreferences.self, from: data)
    }

    /// `notificationpreference_put` for one workspace. It carries no `If-Match` and no
    /// `Idempotency-Key` header.
    static func save(
        workspaceID: String,
        body: PhoneNotificationPreferencesBody,
        client: Client
    ) async throws {
        let payload = try JSONDecoder().decode(
            Components.Schemas.PreferencesBody.self,
            from: try body.jsonBody()
        )
        let output = try await client.notificationpreference_put(
            .init(
                path: .init(workspace_id: workspaceID),
                body: .json(payload)
            )
        )
        guard case .ok = output else {
            throw NotificationPreferencesAPIError.unexpectedResponse
        }
    }
}

/// Failures of the live notification preference calls.
enum NotificationPreferencesAPIError: Error {
    /// The server sent a status other than `200 OK`.
    case unexpectedResponse
}
