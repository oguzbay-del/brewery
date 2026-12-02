import SwiftUI

#if DEBUG
extension ConnectedApp {
    static var previewSamples: [ConnectedApp] {
        let now = Date()
        return [
            ConnectedApp(
                id: UUID(),
                clientId: "https://agent.example/oauth/client.json",
                clientName: "Example Agent",
                workspaceId: UUID(),
                workspaceName: "Home brewery",
                scopes: ["recipes:read", "batches:read"],
                resource: "https://api.gristora.com/mcp",
                lastUsedAt: now.addingTimeInterval(-3600),
                createdAt: now.addingTimeInterval(-86_400 * 7)
            ),
            ConnectedApp(
                id: UUID(),
                clientId: "https://other.example/client.json",
                clientName: "Other MCP",
                workspaceId: UUID(),
                workspaceName: "Business brewery",
                scopes: ["recipes:read", "calc", "costs:read"],
                resource: "https://api.gristora.com/mcp",
                lastUsedAt: now.addingTimeInterval(-86_400 * 3),
                createdAt: now.addingTimeInterval(-86_400 * 14)
            )
        ]
    }
}

#Preview("Loaded") {
    let samples = ConnectedApp.previewSamples
    return ConnectedAppsView(
        store: ConnectedAppsStore(
            service: FixtureConnectedAppsService(apps: samples),
            initialPhase: .ready(samples)
        )
    )
}

#Preview("Empty") {
    ConnectedAppsView(
        store: ConnectedAppsStore(
            service: FixtureConnectedAppsService(apps: []),
            initialPhase: .empty
        )
    )
}

#Preview("Failure") {
    ConnectedAppsView(
        store: ConnectedAppsStore(
            service: FixtureConnectedAppsService(
                failure: APIError.problem(
                    code: "unauthenticated",
                    status: 401,
                    requestId: "req-preview",
                    title: nil
                )
            ),
            initialPhase: .failed(requestID: "req-preview")
        )
    )
}

#Preview("Loading") {
    ConnectedAppsView(
        store: ConnectedAppsStore(
            service: FixtureConnectedAppsService(),
            initialPhase: .loading
        )
    )
}
#endif
