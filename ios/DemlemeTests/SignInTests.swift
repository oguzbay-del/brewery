import AuthenticationServices
@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Fake for the Apple sign-in operations. It records the nonces it gets.
private actor AppleSignInFake: AccountAccessService {
    var nonces = ["nonce-1", "nonce-2", "nonce-3"]
    var sentNonces: [String] = []
    var sentCredentials: [AppleSignInCredential] = []
    var verifiedTokens: [String] = []
    var nonceCalls = 0
    var signInFailure: (any Error)?
    let result = EmailSignInResult(
        session: AccountSession(id: UUID(), token: "session-token", expiresAt: Date().addingTimeInterval(3600)),
        userID: UUID(),
        isNewUser: true,
        conflictingProviders: []
    )

    func setSignInFailure(_ value: (any Error)?) {
        signInFailure = value
    }

    func createSignInNonce() async throws -> String {
        nonceCalls += 1
        return nonces.removeFirst()
    }

    func signInWithApple(
        credential: AppleSignInCredential,
        nonce: String,
        deviceName _: String?
    ) async throws -> EmailSignInResult {
        sentNonces.append(nonce)
        sentCredentials.append(credential)
        if let signInFailure { throw signInFailure }
        return result
    }

    func startEmailLink(email _: String) async throws -> EmailLinkResult { .init(expiresIn: 900) }
    func verifyEmailLink(token: String, deviceName _: String?) async throws -> EmailSignInResult {
        verifiedTokens.append(token)
        return result
    }

    func listIdentities() async throws -> [AccountIdentity] { [] }
    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?,
        expectedEmail _: String?
    ) async throws -> AccountIdentity {
        throw AccountAccessServiceError.unreadableResponse
    }

    func unlinkIdentity(id _: UUID) async throws {}
    func listPasskeys() async throws -> [AccountPasskey] { [] }
    func deletePasskey(id _: UUID) async throws {}
}

/// A fake that implements only the old operations: the Apple ones use the default.
private struct OldFake: AccountAccessService {
    func startEmailLink(email _: String) async throws -> EmailLinkResult { .init(expiresIn: 900) }
    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult {
        throw AccountAccessServiceError.unreadableResponse
    }

    func listIdentities() async throws -> [AccountIdentity] { [] }
    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?,
        expectedEmail _: String?
    ) async throws -> AccountIdentity {
        throw AccountAccessServiceError.unreadableResponse
    }

    func unlinkIdentity(id _: UUID) async throws {}
    func listPasskeys() async throws -> [AccountPasskey] { [] }
    func deletePasskey(id _: UUID) async throws {}
}

/// Answers `auth_nonce_create` and `auth_apple_login`. Records the requests.
private final class AuthTransport: ClientTransport, @unchecked Sendable {
    struct Sent {
        let operationID: String
        let path: String?
        let body: [String: Any]
    }

    var sent: [Sent] = []

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var object: [String: Any] = [:]
        if let body {
            let data = try await Data(collecting: body, upTo: 1 << 20)
            object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        }
        sent.append(Sent(operationID: operationID, path: request.path, body: object))
        let json: String
        let status: HTTPResponse.Status
        switch operationID {
        case "auth_nonce_create":
            status = .created
            json = #"{"nonce":"raw-nonce","expires_at":"2026-12-22T10:10:00Z"}"#
        default:
            status = .ok
            json = """
            {"user":{"id":"0192f1c0-7a3b-7000-8000-00000000000a","display_name":"","contact_email":null},\
            "is_new_user":true,"account_hint":null,\
            "session":{"id":"0192f1c0-7a3b-7000-8000-00000000000b","client":"ios","token":"tok",\
            "csrf_token":null,"expires_at":"2027-02-11T10:00:00Z"}}
            """
        }
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(json))
    }
}

struct SignInLinkTests {
    private let domain = "app.gristora.test"

    @Test("The e-mail link on the app domain gives its token")
    func validLink() throws {
        let url = try #require(URL(string: "https://app.gristora.test/auth/email?token=abc_DEF-123"))
        #expect(SignInLink.emailToken(from: url, domain: domain) == "abc_DEF-123")
    }

    @Test("The host compare ignores case")
    func hostCase() throws {
        let url = try #require(URL(string: "https://APP.Gristora.test/auth/email?token=t1"))
        #expect(SignInLink.emailToken(from: url, domain: domain) == "t1")
    }

    @Test("Other hosts, paths, schemes and empty tokens give nil")
    func rejectedLinks() throws {
        let urls = [
            "https://evil.example/auth/email?token=t1",
            "https://app.gristora.test/invite?token=t1",
            "https://app.gristora.test/auth/email/extra?token=t1",
            "http://app.gristora.test/auth/email?token=t1",
            "gristora://auth/email?token=t1",
            "https://app.gristora.test/auth/email",
            "https://app.gristora.test/auth/email?token=",
        ]
        for raw in urls {
            let url = try #require(URL(string: raw))
            #expect(SignInLink.emailToken(from: url, domain: domain) == nil, "\(raw)")
        }
    }

    @Test("Without a configured domain no link is accepted")
    func noDomain() throws {
        let url = try #require(URL(string: "https://app.gristora.test/auth/email?token=t1"))
        #expect(SignInLink.emailToken(from: url, domain: nil) == nil)
    }

    @Test("The domain comes from Info.plist; an unresolved build setting is ignored")
    func domainFromInfoPlist() {
        #expect(SignInLink.domain(infoDictionary: [SignInLink.domainKey: " App.Gristora.test "]) == domain)
        #expect(SignInLink.domain(infoDictionary: [SignInLink.domainKey: "$(GRISTORA_APP_LINK_DOMAIN)"]) == nil)
        #expect(SignInLink.domain(infoDictionary: [SignInLink.domainKey: ""]) == nil)
        #expect(SignInLink.domain(infoDictionary: [:]) == nil)
    }
}

struct AppleSignInTests {
    @Test("The request nonce is the lower-case hex SHA-256 of the raw nonce (server rule)")
    func hashedNonce() {
        #expect(
            AppleSignIn.hashedNonce("abc")
                == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        )
    }

    @Test("The credential keeps the identity token, the code and the name")
    func credential() throws {
        var name = PersonNameComponents()
        name.givenName = "Sam"
        name.familyName = "Brewer"
        let credential = try AppleSignIn.credential(
            identityToken: Data("jwt.value.sig".utf8),
            authorizationCode: Data("code-1".utf8),
            fullName: name
        )
        #expect(credential.identityToken == "jwt.value.sig")
        #expect(credential.authorizationCode == "code-1")
        #expect(credential.displayName?.contains("Sam") == true)
    }

    @Test("A missing identity token is an error; an empty name gives nil")
    func missingToken() throws {
        #expect(throws: AppleSignInError.missingIdentityToken) {
            try AppleSignIn.credential(identityToken: nil, authorizationCode: nil, fullName: nil)
        }
        let credential = try AppleSignIn.credential(
            identityToken: Data("jwt".utf8),
            authorizationCode: Data(),
            fullName: PersonNameComponents()
        )
        #expect(credential.authorizationCode == nil)
        #expect(credential.displayName == nil)
    }

    @Test("A user cancel is not a failure")
    func cancel() {
        #expect(AppleSignIn.error(from: ASAuthorizationError(.canceled)) == .canceled)
        #expect(AppleSignIn.error(from: ASAuthorizationError(.failed)) == .failed)
        #expect(AppleSignIn.error(from: AccountAccessServiceError.unreadableResponse) == .failed)
    }
}

@MainActor
struct SignInStoreTests {
    @Test("The store gets a nonce and sends the raw nonce with the credential")
    func appleSignIn() async {
        let fake = AppleSignInFake()
        let store = AccountAccessStore(service: fake)
        await store.prepareAppleSignIn()
        #expect(store.appleNonce == "nonce-1")
        #expect(store.hashedAppleNonce == AppleSignIn.hashedNonce("nonce-1"))

        let credential = AppleSignInCredential(identityToken: "jwt", authorizationCode: "code", displayName: "Sam")
        let ok = await store.signInWithApple(credential, deviceName: "iPad")

        #expect(ok)
        #expect(store.signInResult?.session.token == "session-token")
        #expect(store.appleNonce == nil)
        #expect(!store.providerSignInFailed)
        #expect(await fake.sentNonces == ["nonce-1"])
        #expect(await fake.sentCredentials == [credential])
    }

    @Test("A refused token shows the sign-in error and gets a new nonce")
    func appleSignInFailure() async {
        let fake = AppleSignInFake()
        await fake.setSignInFailure(APIError.problem(code: "validation", status: 422, requestId: "r1", title: nil))
        let store = AccountAccessStore(service: fake)
        await store.prepareAppleSignIn()

        let ok = await store.signInWithApple(
            AppleSignInCredential(identityToken: "jwt", authorizationCode: nil, displayName: nil)
        )

        #expect(!ok)
        #expect(store.providerSignInFailed)
        #expect(store.failure != nil)
        #expect(store.signInResult == nil)
        #expect(store.appleNonce == "nonce-2")
    }

    @Test("Without a nonce the store sends nothing")
    func noNonce() async {
        let fake = AppleSignInFake()
        let store = AccountAccessStore(service: fake)
        let ok = await store.signInWithApple(
            AppleSignInCredential(identityToken: "jwt", authorizationCode: nil, displayName: nil)
        )
        #expect(!ok)
        #expect(await fake.sentNonces.isEmpty)
    }

    @Test("A cancel shows nothing; another ceremony error shows the sign-in error")
    func ceremonyErrors() {
        let store = AccountAccessStore(service: AppleSignInFake())
        store.appleCeremonyFailed(.canceled)
        #expect(!store.providerSignInFailed)
        store.appleCeremonyFailed(.failed)
        #expect(store.providerSignInFailed)
    }

    @Test("A universal link token is verified through the e-mail operation")
    func openedLink() async {
        let fake = AppleSignInFake()
        let store = AccountAccessStore(service: fake)
        let ok = await store.verifyOpenedLink(token: "link-token", deviceName: "iPhone")
        #expect(ok)
        #expect(!store.isVerifyingLink)
        #expect(store.signInResult != nil)
        #expect(await fake.verifiedTokens == ["link-token"])
    }

    @Test("An old fake without the Apple operations fails safely")
    func defaultImplementation() async {
        let store = AccountAccessStore(service: OldFake())
        await store.prepareAppleSignIn()
        #expect(store.appleNonce == nil)
        #expect(store.failure == .unavailable(requestID: nil))
    }

    @Test("The screen shows the link error for an expired link and the Apple error first")
    func gateMessages() {
        let text = SignInGateText.catalog(locale: .en)
        #expect(SignInGateView.failureMessage(providerFailed: false, failure: nil, text: text) == nil)
        #expect(
            SignInGateView.failureMessage(
                providerFailed: false,
                failure: .unauthenticated(requestID: nil),
                text: text
            )?.title == text.linkExpired
        )
        #expect(
            SignInGateView.failureMessage(
                providerFailed: true,
                failure: .unauthenticated(requestID: nil),
                text: text
            )?.title == text.providerFailed
        )
        #expect(!text.title.isEmpty && !text.intro.isEmpty && text.title != "account.sign_in_title")
    }
}

struct LiveAppleSignInServiceTests {
    private static let serverURL = URL(string: "https://api.example.test")!

    @Test("The nonce and the Apple sign-in use the contract operations with client ios")
    func requests() async throws {
        let transport = AuthTransport()
        let service = LiveAccountAccessService(api: APIClient(serverURL: Self.serverURL, transport: transport))

        let nonce = try await service.createSignInNonce()
        let result = try await service.signInWithApple(
            credential: AppleSignInCredential(identityToken: "jwt", authorizationCode: "code", displayName: "Sam"),
            nonce: nonce,
            deviceName: "iPad"
        )

        #expect(nonce == "raw-nonce")
        #expect(result.session.token == "tok")
        #expect(result.isNewUser)
        #expect(transport.sent.map(\.operationID) == ["auth_nonce_create", "auth_apple_login"])
        let body = try #require(transport.sent.last?.body)
        #expect(body["client"] as? String == "ios")
        #expect(body["id_token"] as? String == "jwt")
        #expect(body["authorization_code"] as? String == "code")
        #expect(body["nonce"] as? String == "raw-nonce")
        #expect(body["display_name"] as? String == "Sam")
        #expect(body["device_name"] as? String == "iPad")
    }
}
