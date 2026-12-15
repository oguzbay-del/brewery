import SwiftUI

struct AccountAccessText: Sendable {
    let title: String
    let emailTitle: String
    let emailPrompt: String
    let emailPlaceholder: String
    let sendLink: String
    let linkSent: @Sendable (Int) -> String
    let methodsTitle: String
    let passkeysTitle: String
    let addPasskey: String
    let linkedMethods: String
    let verified: String
    let conflict: @Sendable ([String]) -> String
    let remove: String
    let retry: String
    let openProvider: @Sendable (String) -> String
    let providerLabel: @Sendable (String) -> String
    let failure: @Sendable (AccountAccessFailure) -> SupportFailureText
    var sessionsTitle = UiText.text("account.sessions_title")
    var noSessions = UiText.text("account.sessions_empty")
    var signOut = UiText.text("account.sign_out")
    var currentSession = UiText.text("account.session_current")
}

/// E62 pane-gi. Provider, passkey ceremony, deep-link routing and token persistence
/// are supplied by the shared app integration owner.
struct AccountAccessView: View {
    let store: AccountAccessStore
    let text: AccountAccessText
    let emailToken: String?
    let deviceName: String?
    let startProvider: ((SignInProvider) -> Void)?
    let startPasskey: (() -> Void)?

    @State private var email = ""

    var body: some View {
        Form {
            Section(text.emailTitle) {
                Text(text.emailPrompt)
                    .foregroundStyle(DemlemeColor.label2)
                TextField(text.emailPlaceholder, text: $email)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("account.email")
                Button(text.sendLink) {
                    Task { await store.startEmailLink(email: email) }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(store.isSaving || !AccountAccessStore.isValidEmail(email))
                .accessibilityIdentifier("account.email.send")
                if let result = store.linkResult {
                    Callout(tone: .success, title: text.linkSent(result.expiresIn))
                        .accessibilityIdentifier("account.email.sent")
                }
                if let result = store.signInResult {
                    AccountVerifiedView(result: result, text: text)
                }
            }

            if let startProvider {
                Section {
                    ForEach(SignInProvider.allCases.filter { $0 != .email }, id: \.self) { provider in
                        Button(text.openProvider(provider.rawValue)) {
                            startProvider(provider)
                        }
                        .accessibilityIdentifier("account.provider.\(provider.rawValue)")
                    }
                }
            }

            Section(text.methodsTitle) {
                if store.isLoading {
                    ProgressView()
                        .accessibilityIdentifier("account.methods.loading")
                } else {
                    ForEach(store.identities) { identity in
                        identityRow(identity)
                    }
                    if store.identities.isEmpty {
                        ContentUnavailableView(text.linkedMethods, systemImage: "person.crop.circle.badge.plus")
                    }
                }
            }

            Section(text.sessionsTitle) {
                if store.sessions.isEmpty {
                    ContentUnavailableView(text.noSessions, systemImage: "laptopcomputer")
                } else {
                    ForEach(store.sessions) { session in
                        sessionRow(session)
                    }
                }
            }

            Section(text.passkeysTitle) {
                ForEach(store.passkeys) { passkey in
                    passkeyRow(passkey)
                }
                if let startPasskey {
                    Button(text.addPasskey, action: startPasskey)
                        .accessibilityIdentifier("account.passkey.add")
                }
            }

            if let failure = store.failure {
                let value = text.failure(failure)
                Callout(
                    tone: .error,
                    title: value.title,
                    message: value.message,
                    action: CalloutAction(title: text.retry) {
                        Task { await store.loadMethods() }
                    }
                )
                .accessibilityIdentifier("account.error")
            }
        }
        .navigationTitle(text.title)
        .task {
            await store.loadMethods()
            await store.loadSessions()
            if let emailToken {
                await store.verifyEmailLink(token: emailToken, deviceName: deviceName)
            }
        }
        .accessibilityIdentifier("screen.e62")
    }

    private func identityRow(_ identity: AccountIdentity) -> some View {
        LabeledContent(text.providerLabel(identity.provider), value: identity.label ?? "")
            .swipeActions {
                Button(text.remove, role: .destructive) {
                    Task { await store.unlink(identity) }
                }
                .disabled(store.identities.count == 1 || store.isSaving)
            }
            .accessibilityIdentifier("account.identity.\(identity.id.uuidString)")
    }

    private func sessionRow(_ session: AccountSessionSummary) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                Text(session.deviceName)
                Text(session.lastSeenAt.formatted(date: .abbreviated, time: .shortened))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                if session.isCurrent {
                    Text(text.currentSession)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.green)
                }
            }
            Spacer()
            Button(text.signOut) {
                Task { await store.signOut(session) }
            }
            .buttonStyle(.borderless)
            .disabled(store.isSaving)
            .accessibilityIdentifier("account.session.\(session.id.uuidString)")
        }
    }

    private func passkeyRow(_ passkey: AccountPasskey) -> some View {
        LabeledContent(passkey.name, value: passkey.createdAt.formatted(date: .abbreviated, time: .omitted))
            .swipeActions {
                Button(text.remove, role: .destructive) {
                    Task { await store.removePasskey(passkey) }
                }
                .disabled(store.isSaving)
            }
            .accessibilityIdentifier("account.passkey.\(passkey.id.uuidString)")
    }
}

private struct AccountVerifiedView: View {
    let result: EmailSignInResult
    let text: AccountAccessText

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Label(text.verified, systemImage: "checkmark.circle.fill")
                .foregroundStyle(DemlemeColor.green)
            if !result.conflictingProviders.isEmpty {
                Text(text.conflict(result.conflictingProviders))
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .accessibilityIdentifier("account.email.verified")
    }
}
