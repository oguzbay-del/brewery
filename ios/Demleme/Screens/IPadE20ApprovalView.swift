import SwiftUI

/// E20 approval box: the pending recipe versions with submit, approve, reject and release.
///
/// The screen shows server values only. It contains no formula.
/// Issue #849 binds this view into navigation and the iPad target.
struct IPadE20ApprovalView: View {
    /// Catalog key prefix for E20. Issue #849 adds the keys to the catalog.
    private static let keyPrefix = "e20."

    @State private var store: IPadE20ApprovalStore
    @State private var rejectReason = ""

    @MainActor
    init(service: any IPadE20ApprovalService) {
        _store = State(initialValue: IPadE20ApprovalStore(service: service))
    }

    @MainActor
    init(api: APIClient, recipes: [IPadE20RecipeRef] = []) {
        self.init(service: LiveIPadE20ApprovalService(api: api, recipes: recipes))
    }

    var body: some View {
        Group {
            switch store.phase {
            case .idle, .loading:
                loadingView
            case .empty:
                emptyView
            case let .failed(failure):
                failureView(failure)
            case let .loaded(versions):
                listView(versions)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(DemlemeColor.bg)
        .task {
            await store.load()
        }
        .accessibilityIdentifier("e20.approval")
    }
}

private extension IPadE20ApprovalView {
    var loadingView: some View {
        StateView(kind: .loading, title: text("loading", "Loading approvals"))
    }

    var emptyView: some View {
        StateView(
            kind: .empty,
            title: text("empty.title", "No version waits for review"),
            message: text("empty.message", "Start a review from a recipe version."),
            actionTitle: text("reload", "Reload"),
            action: {
                Task { await store.reload() }
            }
        )
    }

    func failureView(_ failure: IPadE20ApprovalFailure) -> some View {
        StateView(
            kind: kind(for: failure),
            title: title(for: failure),
            message: message(for: failure),
            actionTitle: text("retry", "Try again"),
            action: {
                Task { await store.load() }
            }
        )
    }

    func listView(_ versions: [IPadE20PendingVersion]) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text(text("title", "Approval"))
                    .font(.title2.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                Text(text("pending", "Pending versions"))
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
                if let actionFailure = store.actionFailure {
                    Text(message(for: actionFailure))
                        .font(.callout)
                        .foregroundStyle(DemlemeColor.label)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("e20.actionFailure")
                }
                ForEach(versions) { version in
                    card(for: version)
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    func card(for version: IPadE20PendingVersion) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            SummaryCard(
                title: version.recipeName,
                value: version.version,
                unit: "",
                footnote: footnote(for: version)
            )
            TextField(text("reject.reason", "Reason for rejection"), text: $rejectReason)
                .textFieldStyle(.roundedBorder)
                .accessibilityIdentifier("e20.rejectReason")
            actions(for: version)
        }
    }

    func actions(for version: IPadE20PendingVersion) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            ForEach(IPadE20Action.allCases, id: \.self) { action in
                Button {
                    Task { await store.perform(action, on: version, reason: rejectReason) }
                } label: {
                    HStack(spacing: DemlemeMetric.space2) {
                        if store.isBusy(action: action, version: version) {
                            ProgressView()
                                .controlSize(.small)
                        }
                        Text(title(for: action))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(store.isBusy || isMissingReason(for: action))
                .accessibilityIdentifier("e20.action.\(action.rawValue)")
            }
        }
    }

    /// Reject needs a reason. The server requires it.
    func isMissingReason(for action: IPadE20Action) -> Bool {
        action == .reject && rejectReason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    func footnote(for version: IPadE20PendingVersion) -> String {
        let parts = [version.status, version.updatedAt]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
        return parts.joined(separator: " · ")
    }

    func kind(for failure: IPadE20ApprovalFailure) -> StateViewKind {
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            .permission
        case .routeNotReady, .request:
            .error
        }
    }

    func title(for failure: IPadE20ApprovalFailure) -> String {
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            text("permission.title", "Approval is not available")
        case .routeNotReady:
            text("routeNotReady.title", "Review routes are not ready")
        case .request:
            text("error.title", "The request failed")
        }
    }

    func title(for action: IPadE20Action) -> String {
        switch action {
        case .submitReview:
            text("action.submitReview", "Submit for review")
        case .approve:
            text("action.approve", "Approve")
        case .reject:
            text("action.reject", "Reject")
        case .release:
            text("action.release", "Release")
        }
    }

    func message(for failure: IPadE20ApprovalFailure) -> String {
        switch failure {
        case .signInRequired:
            text("failure.signIn", "Sign in again. Your session ended.")
        case .forbidden:
            text("failure.forbidden", "You cannot review versions in this workspace.")
        case .noWorkspace:
            text("failure.noWorkspace", "Select a workspace first.")
        case .routeNotReady:
            text("failure.routeNotReady", "The server review routes are not ready. Try again later.")
        case .request:
            text("failure.request", "The server did not accept the request.")
        }
    }

    /// Catalog text for an E20 key. The English fallback shows when the key is not in the catalog.
    func text(_ name: String, _ fallback: String) -> String {
        UiText.text(Self.keyPrefix + name, fallback: fallback)
    }
}

#Preview("Approval box") {
    IPadE20ApprovalView(service: PreviewApprovalService())
        .background(DemlemeColor.bg)
}

private struct PreviewApprovalService: IPadE20ApprovalService {
    func pendingVersions() async throws -> [IPadE20PendingVersion] {
        [
            IPadE20PendingVersion(
                id: "version-1",
                recipeName: "Pale Ale",
                version: "3",
                status: "in_review",
                updatedAt: nil
            ),
        ]
    }

    func submitReview(versionID: String) async throws {}
    func approve(versionID: String) async throws {}
    func reject(versionID: String, reason: String) async throws {}
    func release(versionID: String) async throws {}
}
