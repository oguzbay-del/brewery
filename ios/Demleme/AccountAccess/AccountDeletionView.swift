import SwiftUI

/// E48 (`pane-ac`): account deletion on the iPad and on the iPhone
/// (owner decision of 24.12.2026; it replaces the deletion part of K34).
struct AccountDeletionView: View {
    @State private var store: AccountDeletionStore
    @State private var ceremonies = SystemSignInCeremonies()
    @State private var asksConfirmation = false
    private let text: AccountDeletionText

    init(store: AccountDeletionStore, text: AccountDeletionText = AccountDeletionText()) {
        _store = State(initialValue: store)
        self.text = text
    }

    var body: some View {
        Form {
            switch store.phase {
            case .loading:
                ProgressView(UiText.text("daily.loading"))
                    .accessibilityIdentifier("account.deletion.loading")
            case .failed:
                Callout(
                    tone: .error,
                    title: text.loadFailed,
                    action: CalloutAction(title: text.retry) {
                        Task { await store.load() }
                    }
                )
                .accessibilityIdentifier("account.deletion.failed")
            case .ready:
                if let pending = store.pending {
                    pendingSection(pending)
                } else {
                    requestSection
                }
                messageSection
            }
        }
        .navigationTitle(text.title)
        .task { await store.load() }
        .alert(text.confirmTitle, isPresented: $asksConfirmation) {
            Button(text.title, role: .destructive) {
                Task { await store.request(ceremonies: ceremonies, notice: text.signedOutNotice) }
            }
            Button(text.keep, role: .cancel) {}
        } message: {
            Text(text.confirmBody)
        }
        .accessibilityIdentifier("screen.e48.deletion")
    }

    private var requestSection: some View {
        Section {
            Text(text.intro)
                .foregroundStyle(DemlemeColor.label2)
            Button(text.title) { asksConfirmation = true }
                .buttonStyle(.gristoraDestructive)
                .disabled(store.isBusy)
                .accessibilityIdentifier("account.deletion.request")
        }
    }

    private func pendingSection(_ deletion: AccountDeletion) -> some View {
        Section {
            Callout(tone: .warning, title: text.pendingTitle)
                .accessibilityIdentifier("account.deletion.pending")
            LabeledContent(text.requestedAt, value: text.date(deletion.requestedAt))
            LabeledContent(text.purgeAt, value: text.date(deletion.purgeAt))
            Button(text.cancel) {
                Task { await store.cancel() }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(store.isBusy)
            .accessibilityIdentifier("account.deletion.cancel")
        }
    }

    @ViewBuilder
    private var messageSection: some View {
        if let message {
            Section {
                Callout(tone: .error, title: message)
                    .accessibilityIdentifier("account.deletion.message")
            }
        }
    }

    private var message: String? {
        if let problem = store.problem { return text.problem(problem) }
        if store.access.needsRecentSignIn { return text.signInAgain }
        if store.access.ceremonyFailed { return text.ceremonyFailed }
        if store.access.failure != nil || store.cancelFailed { return text.actionFailed }
        return nil
    }
}
