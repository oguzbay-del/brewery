import Foundation
import SwiftUI

/// E62 pane-gi: iPad shell for the account access screen.
///
/// The view makes no auth call. The caller supplies the provider and passkey
/// actions through closures, and `AccountAccessStore` performs each request
/// through `AccountAccessService`. Route and catalog binding waits for #849.
struct AccountAccessIPadView: View {
    private let store: AccountAccessStore
    private let text: AccountAccessText
    private let emailToken: String?
    private let deviceName: String?
    private let startProvider: ((SignInProvider) -> Void)?
    private let startPasskey: (() -> Void)?

    @SceneStorage("ipad.e62.inspector") private var showInspector = false

    init(
        store: AccountAccessStore,
        text: AccountAccessText,
        emailToken: String? = nil,
        deviceName: String? = nil,
        startProvider: ((SignInProvider) -> Void)? = nil,
        startPasskey: (() -> Void)? = nil
    ) {
        self.store = store
        self.text = text
        self.emailToken = emailToken
        self.deviceName = deviceName
        self.startProvider = startProvider
        self.startPasskey = startPasskey
    }

    var body: some View {
        NavigationStack {
            AccountAccessView(
                store: store,
                text: text,
                emailToken: emailToken,
                deviceName: deviceName,
                startProvider: startProvider,
                startPasskey: startPasskey
            )
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        showInspector.toggle()
                    } label: {
                        Image(systemName: "sidebar.trailing")
                    }
                    .accessibilityLabel(Text(verbatim: "E62 pane-gi"))
                    .accessibilityIdentifier("ipad.account.inspector_toggle")
                }
            }
            .inspector(isPresented: $showInspector) {
                AccountAccessIPadInspector()
                    .inspectorColumnWidth(
                        min: DemlemeMetric.inspectorMin,
                        ideal: DemlemeMetric.inspectorIdeal,
                        max: DemlemeMetric.inspectorMax
                    )
            }
        }
        .tint(DemlemeColor.tint)
    }
}

/// Screen reference for the iPad inspector. It holds technical names only.
private struct AccountAccessIPadInspector: View {
    private static let operations = [
        "auth_email_start",
        "auth_email_verify",
        "auth_nonce_create",
        "auth_apple_login",
        "auth_google_login",
        "me_identities_list",
        "me_identities_link",
        "me_identities_unlink",
        "me_passkeys_list",
        "me_passkeys_delete",
    ]

    var body: some View {
        List {
            Section("E62") {
                LabeledContent("Panel", value: "pane-gi")
                LabeledContent("Platform", value: "iPad")
                LabeledContent("Mode", value: "home")
            }
            Section("API") {
                ForEach(Self.operations, id: \.self) { operation in
                    Text(operation)
                        .textSelection(.enabled)
                }
            }
        }
        .accessibilityIdentifier("ipad.account.inspector")
    }
}

#if DEBUG
/// Preview-only service. It holds no network call.
private struct PreviewAccountAccessService: AccountAccessService {
    var identities = [
        AccountIdentity(id: UUID(), provider: "apple", label: nil, linkedAt: Date()),
        AccountIdentity(id: UUID(), provider: "email", label: "emma@example.com", linkedAt: Date()),
    ]
    var passkeys = [
        AccountPasskey(id: UUID(), name: "This iPad", createdAt: Date(), lastUsedAt: nil),
    ]
    var emailResult = EmailLinkResult(expiresIn: 900)

    func startEmailLink(email _: String) async throws -> EmailLinkResult {
        emailResult
    }

    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult {
        EmailSignInResult(
            session: AccountSession(
                id: UUID(),
                token: "preview-session",
                expiresAt: Date().addingTimeInterval(3600)
            ),
            userID: UUID(),
            isNewUser: false,
            conflictingProviders: ["apple"]
        )
    }

    func listIdentities() async throws -> [AccountIdentity] {
        identities
    }

    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?
    ) async throws -> AccountIdentity {
        throw AccountAccessServiceError.unreadableResponse
    }

    func unlinkIdentity(id _: UUID) async throws {}

    func listPasskeys() async throws -> [AccountPasskey] {
        passkeys
    }

    func deletePasskey(id _: UUID) async throws {}
}

private extension AccountAccessText {
    static func preview(locale: KatalogLocale) -> AccountAccessText {
        let tr = locale == .tr
        return AccountAccessText(
            title: tr ? "Giriş ve hesap" : "Sign in and account",
            emailTitle: tr ? "E-posta bağlantısı" : "Email link",
            emailPrompt: tr
                ? "E-posta adresine tek kullanımlık bir bağlantı göndeririz."
                : "We send a one-time link to your email address.",
            emailPlaceholder: tr ? "ad@ornek.com" : "name@example.com",
            sendLink: tr ? "Bağlantı gönder" : "Send link",
            linkSent: { expiresIn in
                tr
                    ? "Bağlantı gönderildi. \(expiresIn) saniye geçerli."
                    : "Link sent. It is valid for \(expiresIn) seconds."
            },
            methodsTitle: tr ? "Giriş yöntemleri" : "Sign-in methods",
            passkeysTitle: tr ? "Geçiş anahtarları" : "Passkeys",
            addPasskey: tr ? "Geçiş anahtarı ekle" : "Add passkey",
            linkedMethods: tr ? "Bağlı yöntem yok" : "No linked methods",
            verified: tr ? "Giriş doğrulandı" : "Sign-in verified",
            conflict: { providers in
                let list = providers.joined(separator: ", ")
                return tr
                    ? "Bu e-posta şu yöntemlerde kayıtlı: \(list)."
                    : "This email is registered with: \(list)."
            },
            remove: tr ? "Kaldır" : "Remove",
            retry: tr ? "Yeniden dene" : "Try again",
            openProvider: { provider in
                tr ? "\(provider) ile giriş yap" : "Sign in with \(provider)"
            },
            providerLabel: { provider in
                switch provider {
                case "apple": "Apple"
                case "google": "Google"
                case "email": tr ? "E-posta" : "Email"
                default: provider
                }
            },
            failure: { failure in
                switch failure {
                case .unauthenticated:
                    return SupportFailureText(
                        title: tr ? "Giriş gerekir" : "Sign in required",
                        message: tr
                            ? "Hesap ekranını görmek için giriş yap."
                            : "Sign in to view the account screen."
                    )
                case .forbidden:
                    return SupportFailureText(
                        title: tr ? "Yetki yok" : "Access denied",
                        message: tr
                            ? "Bu iş için hesap yetkisi gerekir."
                            : "An account permission is required."
                    )
                case .conflict:
                    return SupportFailureText(
                        title: tr ? "Çakışma" : "Conflict",
                        message: tr
                            ? "Bu hesap başka bir yöntemle bağlı."
                            : "This account is linked with another method."
                    )
                case let .unavailable(requestID):
                    let suffix = requestID.map { " · \($0)" } ?? ""
                    return SupportFailureText(
                        title: tr ? "Yüklenemedi" : "Could not load",
                        message: (tr ? "Yeniden dene." : "Try again.") + suffix
                    )
                }
            }
        )
    }
}

#Preview("E62 iPad light TR") {
    AccountAccessIPadView(
        store: AccountAccessStore(service: PreviewAccountAccessService()),
        text: .preview(locale: .tr),
        startProvider: { _ in },
        startPasskey: {}
    )
    .preferredColorScheme(.light)
}

#Preview("E62 iPad dark EN") {
    AccountAccessIPadView(
        store: AccountAccessStore(service: PreviewAccountAccessService()),
        text: .preview(locale: .en),
        startProvider: { _ in },
        startPasskey: {}
    )
    .preferredColorScheme(.dark)
}

#Preview("E62 Dynamic Type") {
    AccountAccessIPadView(
        store: AccountAccessStore(service: PreviewAccountAccessService()),
        text: .preview(locale: .en),
        startProvider: { _ in },
        startPasskey: {}
    )
    .preferredColorScheme(.light)
    .environment(\.dynamicTypeSize, .accessibility5)
}
#endif
