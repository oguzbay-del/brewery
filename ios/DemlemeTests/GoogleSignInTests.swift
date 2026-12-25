import AuthenticationServices
@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private let clientID = "1234-abcd.apps.googleusercontent.com"
private let scheme = "com.googleusercontent.apps.1234-abcd"

private func configuration() throws -> GoogleSignInConfiguration {
    try #require(GoogleSignInConfiguration(clientID: clientID))
}

private func query(_ url: URL) -> [String: String] {
    let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    return Dictionary(items.map { ($0.name, $0.value ?? "") }) { first, _ in first }
}

private func form(_ request: URLRequest) -> [String: String] {
    var components = URLComponents()
    components.percentEncodedQuery = request.httpBody.flatMap { String(data: $0, encoding: .utf8) }
    return Dictionary((components.queryItems ?? []).map { ($0.name, $0.value ?? "") }) { first, _ in first }
}

struct GoogleSignInConfigurationTests {
    @Test("The callback scheme is the reversed client id")
    func reversedClientID() throws {
        let value = try #require(GoogleSignInConfiguration(clientID: " \(clientID)\n"))
        #expect(value.clientID == clientID)
        #expect(value.callbackScheme == scheme)
        #expect(value.redirectURI == "\(scheme):/oauth2redirect")
    }

    @Test("An empty or wrong value gives no configuration, so no button shows", arguments: [
        "",
        "  ",
        "$(GRISTORA_GOOGLE_CLIENT_ID)",
        ".apps.googleusercontent.com",
        "1234-abcd",
        "1234/abcd.apps.googleusercontent.com",
        "1234-abcd.apps.googleusercontent.com.evil.example",
    ])
    func rejected(raw: String) {
        #expect(GoogleSignInConfiguration(clientID: raw) == nil)
    }

    @Test("The value comes from Info.plist")
    func infoPlist() {
        let key = GoogleSignInConfiguration.clientIDKey
        #expect(GoogleSignInConfiguration.current(infoDictionary: [key: clientID])?.clientID == clientID)
        #expect(GoogleSignInConfiguration.current(infoDictionary: [key: ""]) == nil)
        #expect(GoogleSignInConfiguration.current(infoDictionary: [:]) == nil)
        #expect(GoogleSignInConfiguration.current(infoDictionary: nil) == nil)
    }
}

struct GoogleSignInRequestTests {
    @Test("The challenge follows the example of RFC 7636, appendix B")
    func challenge() {
        let attempt = GoogleSignInAttempt(
            verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
            state: "s",
            nonce: "n"
        )
        #expect(attempt.challenge == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
    }

    @Test("Each attempt has new values of the permitted length and characters")
    func randomValues() {
        let first = GoogleSignInAttempt(nonce: "n")
        let second = GoogleSignInAttempt(nonce: "n")
        #expect(Set([first.verifier, first.state, second.verifier, second.state]).count == 4)
        let allowed = Set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
        #expect(first.verifier.count == 43)
        #expect(first.verifier.allSatisfy { allowed.contains($0) })
    }

    @Test("The page has the PKCE values, the state and the raw nonce, and not the verifier")
    func authorizationURL() throws {
        let attempt = GoogleSignInAttempt(verifier: "verifier-1", state: "state-1", nonce: "raw-nonce")
        let url = try GoogleSignIn.authorizationURL(configuration(), attempt: attempt)
        #expect(url.absoluteString.hasPrefix("https://accounts.google.com/o/oauth2/v2/auth?"))
        #expect(!url.absoluteString.contains("verifier-1"))
        #expect(query(url) == [
            "response_type": "code",
            "client_id": clientID,
            "redirect_uri": "\(scheme):/oauth2redirect",
            "scope": "openid email profile",
            "state": "state-1",
            "nonce": "raw-nonce",
            "code_challenge": attempt.challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        ])
    }

    @Test("The token request has the verifier, no client secret, and encodes the code")
    func tokenRequest() throws {
        let attempt = GoogleSignInAttempt(verifier: "verifier-1", state: "state-1", nonce: "n")
        let request = try GoogleSignIn.tokenRequest(
            code: "4/0A+b&c=d",
            configuration: configuration(),
            attempt: attempt
        )
        #expect(request.url?.absoluteString == "https://oauth2.googleapis.com/token")
        #expect(request.httpMethod == "POST")
        #expect(request.value(forHTTPHeaderField: "Content-Type") == "application/x-www-form-urlencoded")
        let body = try #require(request.httpBody.flatMap { String(data: $0, encoding: .utf8) })
        #expect(body.contains("code=4%2F0A%2Bb%26c%3Dd&"))
        #expect(form(request) == [
            "grant_type": "authorization_code",
            "client_id": clientID,
            "code": "4/0A+b&c=d",
            "code_verifier": "verifier-1",
            "redirect_uri": "\(scheme):/oauth2redirect",
        ])
    }
}

struct GoogleSignInAnswerTests {
    private func code(_ address: String) throws -> String {
        let url = try #require(URL(string: address))
        return try GoogleSignIn.authorizationCode(from: url, configuration: configuration(), state: "state-1")
    }

    @Test("The answer with the state of the attempt gives the decoded code")
    func validAnswer() throws {
        #expect(try code("\(scheme):/oauth2redirect?state=state-1&code=4%2F0Ab&scope=openid") == "4/0Ab")
    }

    @Test("Another state, scheme or path, and a missing or double value, are failures", arguments: [
        "\(scheme):/oauth2redirect?state=other&code=c",
        "\(scheme):/oauth2redirect?code=c",
        "\(scheme):/oauth2redirect?state=state-1",
        "\(scheme):/oauth2redirect?state=state-1&code=",
        "\(scheme):/oauth2redirect?state=state-1&code=c&code=d",
        "\(scheme):/oauth2redirect?state=state-1&state=other&code=c",
        "\(scheme):/other?state=state-1&code=c",
        "gristora:/oauth2redirect?state=state-1&code=c",
        "\(scheme):/oauth2redirect?state=state-1&error=server_error",
        "\(scheme):/oauth2redirect?state=other&error=access_denied",
    ])
    func rejected(address: String) {
        #expect(throws: SignInCeremonyError.failed) { try code(address) }
    }

    @Test("A refusal at Google is a cancel")
    func denied() {
        #expect(throws: SignInCeremonyError.canceled) {
            try code("\(scheme):/oauth2redirect?state=state-1&error=access_denied")
        }
    }

    @Test("The token answer gives only the identity token")
    func tokenAnswer() throws {
        let good = Data(#"{"access_token":"a","id_token":"h.p.s","expires_in":3599}"#.utf8)
        #expect(try GoogleSignIn.credential(from: good, status: 200).identityToken == "h.p.s")
        #expect(throws: SignInCeremonyError.failed) { try GoogleSignIn.credential(from: good, status: 400) }
        for bad in [#"{"access_token":"a"}"#, #"{"id_token":""}"#, "<html>"] {
            #expect(throws: SignInCeremonyError.failed) {
                try GoogleSignIn.credential(from: Data(bad.utf8), status: 200)
            }
        }
    }

    @Test("A closed sheet is a cancel; another error is a failure")
    func sheetResult() throws {
        let url = try #require(URL(string: "\(scheme):/oauth2redirect"))
        let canceled = ASWebAuthenticationSessionError(.canceledLogin)
        let broken = ASWebAuthenticationSessionError(.presentationContextInvalid)
        #expect(WebAuthorizationSession.result(url: url, error: nil) == .success(url))
        #expect(WebAuthorizationSession.result(url: nil, error: canceled) == .failure(.canceled))
        #expect(WebAuthorizationSession.result(url: nil, error: broken) == .failure(.failed))
        #expect(WebAuthorizationSession.result(url: nil, error: nil) == .failure(.failed))
    }
}

private actor SentRequests {
    private(set) var all: [URLRequest] = []

    func add(_ request: URLRequest) {
        all.append(request)
    }
}

@MainActor
struct GoogleSignInFlowTests {
    /// Google as the flow sees it. `state` replaces the state of the page when it is not `nil`.
    private func makeFlow(_ sent: SentRequests, state: String? = nil, status: Int = 200) throws -> GoogleSignInFlow {
        try GoogleSignInFlow(
            configuration: configuration(),
            authorize: { page, callbackScheme in
                let answered = state ?? query(page)["state"] ?? ""
                return try #require(URL(string: "\(callbackScheme):/oauth2redirect?state=\(answered)&code=code-1"))
            },
            send: { request in
                await sent.add(request)
                let url = try #require(request.url)
                let response = try #require(
                    HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)
                )
                return (Data(#"{"id_token":"h.p.s"}"#.utf8), response)
            }
        )
    }

    @Test("The flow exchanges the code of the answer for the identity token")
    func success() async throws {
        let sent = SentRequests()
        let credential = try await makeFlow(sent).credential(rawNonce: "raw")
        #expect(credential == GoogleSignInCredential(identityToken: "h.p.s"))
        let request = try #require(await sent.all.first)
        #expect(form(request)["code"] == "code-1")
        #expect(form(request)["code_verifier"]?.count == 43)
    }

    @Test("An answer with a wrong state sends no code")
    func wrongState() async throws {
        let sent = SentRequests()
        let flow = try makeFlow(sent, state: "forged")
        await #expect(throws: SignInCeremonyError.failed) { try await flow.credential(rawNonce: "raw") }
        #expect(await sent.all.isEmpty)
    }

    @Test("A refused exchange is a failure")
    func refusedExchange() async throws {
        let flow = try makeFlow(SentRequests(), status: 400)
        await #expect(throws: SignInCeremonyError.failed) { try await flow.credential(rawNonce: "raw") }
    }
}

@MainActor
private final class GoogleCeremonies: SignInCeremonies {
    var error: SignInCeremonyError?
    private(set) var nonces: [String] = []

    func googleCredential(rawNonce: String) async throws -> GoogleSignInCredential {
        nonces.append(rawNonce)
        if let error { throw error }
        return GoogleSignInCredential(identityToken: "h.p.s")
    }

    func appleCredential(rawNonce _: String) async throws -> AppleSignInCredential { throw SignInCeremonyError.failed }
    func createPasskey(_: PasskeyCeremony) async throws -> PasskeyRegistrationAnswer {
        throw SignInCeremonyError.failed
    }

    func assertPasskey(_: PasskeyCeremony) async throws -> PasskeyAssertionAnswer { throw SignInCeremonyError.failed }
}

/// Answers `auth_nonce_create` and `auth_google_login`.
private actor GoogleTransport: ClientTransport {
    private(set) var operations: [String] = []
    private(set) var loginBody = Data()
    private let isRefused: Bool

    init(isRefused: Bool = false) {
        self.isRefused = isRefused
    }

    func send(
        _: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        operations.append(operationID)
        if operationID == "auth_nonce_create" {
            return answer(.created, #"{"nonce":"raw-nonce","expires_at":"2026-12-22T10:10:00Z"}"#)
        }
        if let body { loginBody = try await Data(collecting: body, upTo: 1 << 16) }
        guard !isRefused else {
            return answer(.unauthorized, #"{"code":"unauthenticated","status":401,"title":"Unauthorized"}"#)
        }
        return answer(.ok, """
        {"user":{"id":"0192f1c0-7a3b-7000-8000-00000000000a","display_name":"","contact_email":null},\
        "is_new_user":true,"account_hint":null,\
        "session":{"id":"0192f1c0-7a3b-7000-8000-00000000000b","client":"ios","token":"tok",\
        "csrf_token":null,"expires_at":"2027-02-11T10:00:00Z"}}
        """)
    }

    private func answer(_ status: HTTPResponse.Status, _ json: String) -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = status == .unauthorized ? "application/problem+json" : "application/json"
        return (response, HTTPBody(json))
    }
}

@MainActor
struct GoogleSignInStoreTests {
    private func makeStore(
        _ transport: GoogleTransport,
        tokens: InMemorySessionTokenStore
    ) throws -> AccountAccessStore {
        let api = try APIClient(serverURL: #require(URL(string: "https://api.example.test")), transport: transport)
        return AccountAccessStore(
            service: LiveAccountAccessService(api: api, tokenStore: tokens),
            tokenStore: tokens,
            linkRequest: KeychainEmailLinkRequestStore(item: InMemorySessionTokenStore())
        )
    }

    @Test("The sign-in uses the nonce of the server and the contract operation with client ios")
    func signsIn() async throws {
        let transport = GoogleTransport()
        let tokens = InMemorySessionTokenStore()
        let store = try makeStore(transport, tokens: tokens)
        let ceremonies = GoogleCeremonies()

        let ok = await store.signInWithGoogle(ceremonies: ceremonies, deviceName: "iPad")

        #expect(ok)
        #expect(store.signInResult?.session.token == "tok")
        #expect(tokens.token() == "tok")
        #expect(ceremonies.nonces == ["raw-nonce"])
        #expect(await transport.operations == ["auth_nonce_create", "auth_google_login"])
        let body = try JSONSerialization.jsonObject(with: await transport.loginBody) as? [String: Any]
        #expect(body?["client"] as? String == "ios")
        #expect(body?["id_token"] as? String == "h.p.s")
        #expect(body?["nonce"] as? String == "raw-nonce")
        #expect(body?["device_name"] as? String == "iPad")
    }

    @Test("A cancel shows nothing; a failed sheet shows the sign-in error and sends no token")
    func ceremonyErrors() async throws {
        let transport = GoogleTransport()
        let store = try makeStore(transport, tokens: InMemorySessionTokenStore())
        let ceremonies = GoogleCeremonies()

        ceremonies.error = .canceled
        #expect(await store.signInWithGoogle(ceremonies: ceremonies) == false)
        #expect(!store.providerSignInFailed)
        #expect(store.failure == nil)

        ceremonies.error = .failed
        #expect(await store.signInWithGoogle(ceremonies: ceremonies) == false)
        #expect(store.providerSignInFailed)
        #expect(!store.isSaving)
        #expect(await transport.operations == ["auth_nonce_create", "auth_nonce_create"])
    }

    @Test("A token that the server refuses shows the sign-in error and not the expired-link error")
    func refusedToken() async throws {
        let tokens = InMemorySessionTokenStore()
        let store = try makeStore(GoogleTransport(isRefused: true), tokens: tokens)

        #expect(await store.signInWithGoogle(ceremonies: GoogleCeremonies()) == false)

        #expect(store.providerSignInFailed)
        #expect(tokens.token() == nil)
        let text = SignInGateText.catalog(locale: .en)
        let message = SignInGateView.failureMessage(
            providerFailed: store.providerSignInFailed,
            failure: store.failure,
            text: text
        )
        #expect(message?.title == text.providerFailed)
    }
}
