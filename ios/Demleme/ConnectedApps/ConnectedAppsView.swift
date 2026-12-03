import SwiftUI

/// Settings › Connected apps: list the MCP and open API connections of the caller, show
/// their scopes and last use, and remove one or all of them.
struct ConnectedAppsView: View {
    let store: ConnectedAppsStore

    @State private var pendingRevoke: ConnectedApp?
    @State private var showingClearAllFirst = false
    @State private var showingClearAllSecond = false

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(UiText.text("connected_apps.title", fallback: "Connected apps"))
                .toolbar { toolbarContent }
                .task { await store.load() }
                .confirmationDialog(
                    UiText.text("connected_apps.confirm_revoke_title", fallback: "Remove this connection?"),
                    isPresented: revokeDialogBinding,
                    titleVisibility: .visible,
                    presenting: pendingRevoke
                ) { app in
                    Button(role: .destructive) {
                        pendingRevoke = nil
                        Task { await store.revoke(grantID: app.id) }
                    } label: {
                        Text(UiText.text("connected_apps.confirm_remove", fallback: "Remove"))
                    }
                    Button(role: .cancel) {
                        pendingRevoke = nil
                    } label: {
                        Text(UiText.text("connected_apps.confirm_cancel", fallback: "Cancel"))
                    }
                } message: { app in
                    Text(app.clientName)
                }
                .confirmationDialog(
                    UiText.text("connected_apps.confirm_clear_first", fallback: "Remove all connections?"),
                    isPresented: $showingClearAllFirst,
                    titleVisibility: .visible
                ) {
                    Button(role: .destructive) {
                        showingClearAllSecond = true
                    } label: {
                        Text(UiText.text("connected_apps.confirm_continue", fallback: "Continue"))
                    }
                    Button(role: .cancel) {} label: {
                        Text(UiText.text("connected_apps.confirm_cancel", fallback: "Cancel"))
                    }
                }
                .confirmationDialog(
                    UiText.text("connected_apps.confirm_clear_second", fallback: "This cannot be undone. Remove all?"),
                    isPresented: $showingClearAllSecond,
                    titleVisibility: .visible
                ) {
                    Button(role: .destructive) {
                        Task { await store.clearAll() }
                    } label: {
                        Text(UiText.text("connected_apps.confirm_remove_all", fallback: "Remove all"))
                    }
                    Button(role: .cancel) {} label: {
                        Text(UiText.text("connected_apps.confirm_cancel", fallback: "Cancel"))
                    }
                }
        }
    }

    private var revokeDialogBinding: Binding<Bool> {
        Binding(
            get: { pendingRevoke != nil },
            set: { if !$0 { pendingRevoke = nil } }
        )
    }

    private var content: some View {
        ConnectedAppsContentView(
            store: store,
            pendingRevoke: $pendingRevoke
        )
    }

    @ToolbarContentBuilder
    private var toolbarContent: some ToolbarContent {
        if case .ready = store.phase {
            ToolbarItem(placement: .topBarTrailing) {
                Button(role: .destructive) {
                    showingClearAllFirst = true
                } label: {
                    Text(UiText.text("connected_apps.clear", fallback: "Remove all"))
                }
            }
        }
    }

}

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
                apps: [],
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
            service: FixtureConnectedAppsService(apps: []),
            initialPhase: .loading
        )
    )
}
#endif
