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

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failed(let requestID):
            errorBox(
                title: UiText.text("connected_apps.error_title", fallback: "Could not load"),
                message: failureMessage(requestID: requestID)
            )
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        case .empty:
            ContentUnavailableView(
                UiText.text("connected_apps.empty_title", fallback: "No connected apps"),
                systemImage: "link.badge.plus",
                description: Text(
                    UiText.text(
                        "connected_apps.empty_message",
                        fallback: "Apps you connect with your account appear here."
                    )
                )
            )
        case .ready(let apps):
            List {
                if let notice = store.notice {
                    Section {
                        errorBox(
                            title: UiText.text("connected_apps.notice_title", fallback: "Notice"),
                            message: notice
                        )
                    }
                }
                Section {
                    ForEach(apps) { app in
                        row(app)
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button(role: .destructive) {
                                    pendingRevoke = app
                                } label: {
                                    Text(UiText.text("connected_apps.remove", fallback: "Remove"))
                                }
                            }
                    }
                }
            }
        }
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

    @ViewBuilder
    private func row(_ app: ConnectedApp) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(app.clientName)
                .font(.headline)
            Text(app.workspaceName)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            if !app.scopes.isEmpty {
                HStack(spacing: 6) {
                    ForEach(app.scopes, id: \.self) { scope in
                        scopeChip(scope)
                    }
                }
            }
            HStack {
                Text(lastUsedText(app))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                if store.revokingIDs.contains(app.id) {
                    ProgressView()
                } else {
                    Button(role: .destructive) {
                        pendingRevoke = app
                    } label: {
                        Text(UiText.text("connected_apps.remove", fallback: "Remove"))
                            .font(.caption)
                    }
                    .buttonStyle(.borderless)
                }
            }
        }
        .padding(.vertical, 4)
    }

    @ViewBuilder
    private func scopeChip(_ scope: String) -> some View {
        Text(scope)
            .font(.caption2)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Color.secondary.opacity(0.15))
            .clipShape(Capsule())
    }

    @ViewBuilder
    private func errorBox(title: String, message: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.headline)
                .foregroundStyle(.red)
            Text(message)
                .font(.callout)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(Color.red.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func lastUsedText(_ app: ConnectedApp) -> String {
        if let last = app.lastUsedAt {
            let formatted = last.formatted(.dateTime.year().month().day())
            return UiText.text("connected_apps.last_used", fallback: "Last used") + " " + formatted
        }
        return UiText.text("connected_apps.never_used", fallback: "Never used")
    }

    private func failureMessage(requestID: String?) -> String {
        if let requestID {
            return UiText.text("connected_apps.error_message", fallback: "Failed") + " · " + requestID
        }
        return UiText.text("connected_apps.error_retry", fallback: "Try again.")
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
