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
                .modifier(
                    ConnectedAppsConfirmationModifier(
                        store: store,
                        pendingRevoke: $pendingRevoke,
                        showingClearAllFirst: $showingClearAllFirst,
                        showingClearAllSecond: $showingClearAllSecond
                    )
                )
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failed(let requestID):
            ConnectedAppsErrorBox(
                title: UiText.text("connected_apps.error_title", fallback: "Could not load"),
                message: Self.failureMessage(requestID: requestID)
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
                        ConnectedAppsErrorBox(
                            title: UiText.text("connected_apps.notice_title", fallback: "Notice"),
                            message: notice
                        )
                    }
                }
                Section {
                    ForEach(apps) { app in
                        ConnectedAppsRow(
                            app: app,
                            isRevoking: store.revokingIDs.contains(app.id),
                            onRemove: { pendingRevoke = app }
                        )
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

    private static func failureMessage(requestID: String?) -> String {
        if let requestID {
            return UiText.text("connected_apps.error_message", fallback: "Failed") + " · " + requestID
        }
        return UiText.text("connected_apps.error_retry", fallback: "Try again.")
    }
}

private struct ConnectedAppsRow: View {
    let app: ConnectedApp
    let isRevoking: Bool
    let onRemove: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(app.clientName)
                .font(.headline)
            Text(app.workspaceName)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            if !app.scopes.isEmpty {
                HStack(spacing: 6) {
                    ForEach(app.scopes, id: \.self) { ConnectedAppsScopeChip(scope: $0) }
                }
            }
            HStack {
                Text(Self.lastUsedText(app))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                if isRevoking {
                    ProgressView()
                } else {
                    Button(role: .destructive, action: onRemove) {
                        Text(UiText.text("connected_apps.remove", fallback: "Remove"))
                            .font(.caption)
                    }
                    .buttonStyle(.borderless)
                }
            }
        }
        .padding(.vertical, 4)
    }

    private static func lastUsedText(_ app: ConnectedApp) -> String {
        if let last = app.lastUsedAt {
            let formatted = last.formatted(.dateTime.year().month().day())
            return UiText.text("connected_apps.last_used", fallback: "Last used") + " " + formatted
        }
        return UiText.text("connected_apps.never_used", fallback: "Never used")
    }
}

private struct ConnectedAppsScopeChip: View {
    let scope: String

    var body: some View {
        Text(scope)
            .font(.caption2)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Color.secondary.opacity(0.15))
            .clipShape(Capsule())
    }
}

private struct ConnectedAppsErrorBox: View {
    let title: String
    let message: String

    var body: some View {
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
}

private struct ConnectedAppsConfirmationModifier: ViewModifier {
    let store: ConnectedAppsStore
    @Binding var pendingRevoke: ConnectedApp?
    @Binding var showingClearAllFirst: Bool
    @Binding var showingClearAllSecond: Bool

    func body(content: Content) -> some View {
        addClearAllSecond(
            to: addClearAllFirst(
                to: addRevoke(to: content)
            )
        )
    }

    private var revokeBinding: Binding<Bool> {
        Binding(
            get: { pendingRevoke != nil },
            set: { if !$0 { pendingRevoke = nil } }
        )
    }

    @ViewBuilder
    private func addRevoke(to content: Content) -> some View {
        content.confirmationDialog(
            UiText.text("connected_apps.confirm_revoke_title", fallback: "Remove this connection?"),
            isPresented: revokeBinding,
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
    }

    private func addClearAllFirst<T: View>(to content: T) -> some View {
        content.confirmationDialog(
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
    }

    private func addClearAllSecond<T: View>(to content: T) -> some View {
        content.confirmationDialog(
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
