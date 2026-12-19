import Foundation

/// Live API objects that the app shell gives to its screens.
///
/// The app makes one value at launch. It is `nil` when the API base URL is not configured
/// or when a UI test uses fixture services. A screen without it shows the unavailable state.
struct AppLive: Sendable {
    let api: APIClient
    /// One resolver for all screens, so the app reads `GET /v1/me/session` once.
    let workspace: WorkspaceResolver
}

/// The services that `DemlemeApp` makes at launch.
struct AppServices {
    let modules: any ModulesService
    let scan: any ScanService
    let live: AppLive?
}
