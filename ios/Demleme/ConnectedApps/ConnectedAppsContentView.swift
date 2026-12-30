import SwiftUI

/// The state-specific content for the connected apps screen.
struct ConnectedAppsContentView: View {
    let store: ConnectedAppsStore
    @Binding var pendingRevoke: ConnectedApp?

    var body: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failed(let requestID):
            errorBox(
                title: UiText.text("connected_apps.error_title", fallback: "Could not load"),
                message: failureMessage(requestID: requestID)
            )
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        case .empty:
            StateView(
                kind: .empty,
                title: UiText.text("connected_apps.empty_title", fallback: "No connected apps"),
                message: UiText.text(
                    "connected_apps.empty_message",
                    fallback: "Apps you connect with your account appear here."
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
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(app.clientName)
                .font(.headline)
            Text(app.workspaceName)
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
            if !app.scopes.isEmpty {
                HStack(spacing: DemlemeMetric.space2) {
                    ForEach(app.scopes, id: \.self) { scope in
                        scopeChip(scope)
                    }
                }
            }
            HStack {
                Text(lastUsedText(app))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
                Spacer()
                if store.revokingIDs.contains(app.id) {
                    ProgressView(UiText.text("daily.loading"))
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
        .padding(.vertical, DemlemeMetric.space1)
    }

    private func scopeChip(_ scope: String) -> some View {
        Text(scope)
            .font(.caption2)
            .padding(.horizontal, DemlemeMetric.space2)
            .padding(.vertical, DemlemeMetric.space1)
            .foregroundStyle(DemlemeColor.label)
            .background(DemlemeColor.fill, in: Capsule())
    }

    private func errorBox(title: String, message: String) -> some View {
        Callout(tone: .error, title: title, message: message)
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
