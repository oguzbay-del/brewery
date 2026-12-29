import AuthenticationServices
import SwiftUI

/// Text of the first-launch sign-in screen. All values come from the shared catalog.
struct SignInGateText: Sendable {
    let appName: String
    let title: String
    let intro: String
    let verifyingLink: String
    let providerFailed: String
    let linkExpired: String
    let account: AccountAccessText

    static func catalog(locale: KatalogLocale = .device) -> SignInGateText {
        SignInGateText(
            appName: UiText.text("shell.app_name", locale: locale),
            title: UiText.text("account.sign_in_title", locale: locale),
            intro: UiText.text("account.sign_in_intro", locale: locale),
            verifyingLink: UiText.text("account.verifying_link", locale: locale),
            providerFailed: UiText.text("account.error_sign_in", locale: locale),
            linkExpired: UiText.text("account.error_link_expired", locale: locale),
            account: .catalog(locale: locale)
        )
    }
}

/// An error line of the sign-in screen.
struct SignInGateMessage: Sendable, Equatable {
    let title: String
    let message: String?
}

/// E62 (`pane-gi`) sign-in at first launch: Apple, Google (with a client id) and the e-mail link.
///
/// Plan › Kimlik ve giriş: no password and no sign-up form; the data is on the server, so
/// the app asks for a sign-in at first launch. The view keeps no token: the account service
/// keeps the session (issue #1799). `onSignedIn` runs after the server gives a session.
struct SignInGateView: View {
    let store: AccountAccessStore
    let text: SignInGateText
    let deviceName: String?
    /// Why the app signed out, for example after an account deletion request.
    var notice: String?
    let onSignedIn: () -> Void
    /// Without a client id the screen has no Google button.
    var googleConfiguration = GoogleSignInConfiguration.current()

    @Environment(\.colorScheme) private var colorScheme
    @State private var email = ""
    @State private var ceremonies = SystemSignInCeremonies()

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                        Text(text.appName)
                            .font(.largeTitle.bold())
                            .foregroundStyle(DemlemeColor.label)
                        Text(text.intro)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .accessibilityElement(children: .combine)
                }

                if let notice {
                    Section {
                        Callout(tone: .info, title: notice)
                            .accessibilityIdentifier("signin.notice")
                    }
                }

                Section {
                    appleButton
                }
                .accessibilityIdentifier("signin.apple.section")

                if googleConfiguration != nil {
                    Section {
                        googleButton
                    }
                    .accessibilityIdentifier("signin.google.section")
                }

                emailSection

                if let message = failureMessage {
                    Section {
                        Callout(tone: .error, title: message.title, message: message.message)
                            .accessibilityIdentifier("signin.error")
                    }
                }

                LegalLinksSection()
            }
            .navigationTitle(text.title)
            .navigationBarTitleDisplayMode(.inline)
        }
        .task {
            if store.appleNonce == nil {
                await store.prepareAppleSignIn()
            }
        }
        .onChange(of: store.signInResult) { _, result in
            if result != nil { onSignedIn() }
        }
        .accessibilityIdentifier("screen.e62.signin")
    }

    @ViewBuilder
    private var appleButton: some View {
        SignInWithAppleButton(.signIn) { request in
            // The nonce is fetched when the screen opens; without it the server refuses the token.
            if let nonce = store.appleNonce {
                AppleSignIn.configure(request, rawNonce: nonce)
            }
        } onCompletion: { result in
            switch result {
            case let .success(authorization):
                do {
                    let credential = try AppleSignIn.credential(from: authorization)
                    Task { await store.signInWithApple(credential, deviceName: deviceName) }
                } catch {
                    store.appleCeremonyFailed(AppleSignIn.error(from: error))
                }
            case let .failure(error):
                store.appleCeremonyFailed(AppleSignIn.error(from: error))
            }
        }
        .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
        .frame(minHeight: 44)
        .disabled(store.appleNonce == nil || store.isSaving)
        .accessibilityIdentifier("signin.apple")
    }

    private var googleButton: some View {
        Button {
            Task { await store.signInWithGoogle(ceremonies: ceremonies, deviceName: deviceName) }
        } label: {
            Text(text.account.openProvider(SignInProvider.google.rawValue))
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.gristoraSecondary)
        .disabled(store.isSaving)
        .accessibilityIdentifier("signin.google")
    }

    private var emailSection: some View {
        Section(text.account.emailTitle) {
            Text(text.account.emailPrompt)
                .foregroundStyle(DemlemeColor.label2)
            TextField(text.account.emailPlaceholder, text: $email)
                .keyboardType(.emailAddress)
                .textContentType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("signin.email")
            Button(text.account.sendLink) {
                Task { await store.startEmailLink(email: email) }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(store.isSaving || !AccountAccessStore.isValidEmail(email))
            .accessibilityIdentifier("signin.email.send")
            if let result = store.linkResult {
                Callout(tone: .success, title: text.account.linkSent(result.expiresIn))
                    .accessibilityIdentifier("signin.email.sent")
            }
            if store.isVerifyingLink {
                HStack(spacing: DemlemeMetric.space2) {
                    ProgressView(UiText.text("daily.loading"))
                    Text(text.verifyingLink)
                        .foregroundStyle(DemlemeColor.label2)
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("signin.email.verifying")
            }
        }
    }

    private var failureMessage: SignInGateMessage? {
        SignInGateView.failureMessage(
            providerFailed: store.providerSignInFailed,
            failure: store.failure,
            text: text
        )
    }

    /// The error that the screen shows. Internal so tests can check it.
    static func failureMessage(
        providerFailed: Bool,
        failure: AccountAccessFailure?,
        text: SignInGateText
    ) -> SignInGateMessage? {
        if providerFailed {
            return SignInGateMessage(title: text.providerFailed, message: nil)
        }
        switch failure {
        case .none:
            return nil
        case .unauthenticated:
            // `auth_email_verify` answers 401 for an expired or used link.
            return SignInGateMessage(title: text.linkExpired, message: nil)
        case let .some(value):
            let failureText = text.account.failure(value)
            return SignInGateMessage(title: failureText.title, message: failureText.message)
        }
    }
}
