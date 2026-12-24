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
    var ceremonyFailed = UiText.text("account.error_ceremony")
    var signInAgain = UiText.text("account.error_step_up")
    var linkAddHint = UiText.text("account.link_add_hint")
}

/// Blocks of `AccountAccessView`. iPhone E48 shows `.sessions` only (owner decision 15.12.2026).
enum AccountAccessSection: CaseIterable, Sendable {
    case email, providers, methods, sessions, passkeys

    static let sessionsOnly: Set<AccountAccessSection> = [.sessions]

    /// True when the section needs the data from `loadMethods`.
    var needsMethods: Bool { self == .methods || self == .passkeys }
}

/// E62 pane-gi. The caller supplies the provider and passkey actions (`AccountLinkingScreen`);
/// the account service keeps the token.
struct AccountAccessView: View {
    let store: AccountAccessStore
    let text: AccountAccessText
    let emailToken: String?
    let deviceName: String?
    let startProvider: ((SignInProvider) -> Void)?
    let startPasskey: (() -> Void)?
    /// Removes a passkey. The server asks for a second step, so the caller has the system sheets.
    var removePasskey: ((AccountPasskey) -> Void)?
    var sections: Set<AccountAccessSection> = Set(AccountAccessSection.allCases)
    /// The providers that `startProvider` can link. A linked provider has no button.
    var providers: [SignInProvider] = SignInProvider.allCases.filter { $0 != .email }

    @State private var email = ""

    var body: some View {
        Form {
            if sections.contains(.email) {
                emailSection
            }
            if sections.contains(.providers), let startProvider {
                providerSection(startProvider)
            }
            if sections.contains(.methods) {
                methodsSection
            }
            if sections.contains(.sessions) {
                sessionsSection
            }
            if sections.contains(.passkeys) {
                passkeysSection
            }
            if let failure = store.failure {
                failureCallout(failure)
            }
            linkingCallout
        }
        .navigationTitle(text.title)
        .task {
            await reload()
            if let emailToken {
                await store.verifyEmailLink(token: emailToken, deviceName: deviceName)
            }
        }
        .accessibilityIdentifier("screen.e62")
    }

    private func reload() async {
        await store.reload(sections: sections)
    }

    private var emailSection: some View {
        Section {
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
        } header: {
            Text(text.emailTitle)
        } footer: {
            Text(text.linkAddHint)
        }
        .accessibilityIdentifier("account.email.section")
    }

    private func providerSection(_ startProvider: @escaping (SignInProvider) -> Void) -> some View {
        Section {
            ForEach(providers.filter { !isLinked($0) }, id: \.self) { provider in
                Button(text.openProvider(provider.rawValue)) {
                    startProvider(provider)
                }
                .disabled(store.isSaving)
                .accessibilityIdentifier("account.provider.\(provider.rawValue)")
            }
        }
        .accessibilityIdentifier("account.providers")
    }

    private func isLinked(_ provider: SignInProvider) -> Bool {
        store.identities.contains { $0.provider == provider.rawValue }
    }

    @ViewBuilder
    private var linkingCallout: some View {
        if store.needsRecentSignIn {
            Callout(tone: .warning, title: text.signInAgain)
                .accessibilityIdentifier("account.step_up")
        } else if store.ceremonyFailed {
            Callout(tone: .error, title: text.ceremonyFailed)
                .accessibilityIdentifier("account.ceremony_failed")
        }
    }

    private var methodsSection: some View {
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
        .accessibilityIdentifier("account.methods")
    }

    private var sessionsSection: some View {
        Section(text.sessionsTitle) {
            if store.sessions.isEmpty {
                ContentUnavailableView(text.noSessions, systemImage: "laptopcomputer")
            } else {
                ForEach(store.sessions) { session in
                    sessionRow(session)
                }
            }
        }
        .accessibilityIdentifier("account.sessions")
    }

    private var passkeysSection: some View {
        Section(text.passkeysTitle) {
            ForEach(store.passkeys) { passkey in
                passkeyRow(passkey)
            }
            if let startPasskey {
                Button(text.addPasskey, action: startPasskey)
                    .disabled(store.isSaving)
                    .accessibilityIdentifier("account.passkey.add")
            }
        }
        .accessibilityIdentifier("account.passkeys")
    }

    @ViewBuilder
    private func failureCallout(_ failure: AccountAccessFailure) -> some View {
        let value = text.failure(failure)
        Callout(
            tone: .error,
            title: value.title,
            message: value.message,
            action: CalloutAction(title: text.retry) {
                Task { await reload() }
            }
        )
        .accessibilityIdentifier("account.error")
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
                if let removePasskey {
                    Button(text.remove, role: .destructive) { removePasskey(passkey) }
                        .disabled(store.isSaving)
                }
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
