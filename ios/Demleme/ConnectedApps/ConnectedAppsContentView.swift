import SwiftUI

/// The state-specific content for the connected apps screen.
struct ConnectedAppsContentView: View {
    let store: ConnectedAppsStore
    @Binding var pendingRevoke: ConnectedApp?

    var body: some View {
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

    private func scopeChip(_ scope: String) -> some View {
        Text(scope)
            .font(.caption2)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(Color.secondary.opacity(0.15))
            .clipShape(Capsule())
    }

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
