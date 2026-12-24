@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Synchronization
import XCTest

final class SessionTokenStoreTests: XCTestCase {
    private let baseURL = URL(string: "https://api.test")!

    // MARK: - Middleware

    func testAuthorizationHeaderSentWhenTokenExists() async throws {
        let store = InMemorySessionTokenStore(token: "tok-123")
        let middleware = APIHeadersMiddleware(
            tokenProvider: { store.token() },
            clearToken: { store.clear(ifToken: $0) }
        )
        let seen = Mutex<String?>(nil)
        let request = HTTPRequest(method: .get, scheme: "https", authority: "api.test", path: "/me")
        _ = try await middleware.intercept(
            request,
            body: nil,
            baseURL: baseURL,
            operationID: "test"
        ) { request, _, _ in
            seen.withLock { $0 = request.headerFields[HTTPField.Name("Authorization")!] }
            return (HTTPResponse(status: .ok), nil)
        }
        XCTAssertEqual(seen.withLock { $0 }, "Bearer tok-123")
    }

    func testNoAuthorizationHeaderWithoutToken() async throws {
        let store = InMemorySessionTokenStore()
        let middleware = APIHeadersMiddleware(
            tokenProvider: { store.token() },
            clearToken: { store.clear(ifToken: $0) }
        )
        let seen = Mutex<String?>(nil)
        let request = HTTPRequest(method: .get, scheme: "https", authority: "api.test", path: "/me")
        _ = try await middleware.intercept(
            request,
            body: nil,
            baseURL: baseURL,
            operationID: "test"
        ) { request, _, _ in
            seen.withLock { $0 = request.headerFields[HTTPField.Name("Authorization")!] }
            return (HTTPResponse(status: .ok), nil)
        }
        XCTAssertNil(seen.withLock { $0 })
    }

    func testUnauthorizedResponseClearsToken() async throws {
        let store = InMemorySessionTokenStore(token: "tok-123")
        let middleware = APIHeadersMiddleware(
            tokenProvider: { store.token() },
            clearToken: { store.clear(ifToken: $0) }
        )
        let request = HTTPRequest(method: .get, scheme: "https", authority: "api.test", path: "/me")
        do {
            _ = try await middleware.intercept(
                request,
                body: nil,
                baseURL: baseURL,
                operationID: "test"
            ) { _, _, _ in
                (HTTPResponse(status: .unauthorized), nil)
            }
            XCTFail("Expected the middleware to throw on 401")
        } catch {
            // The middleware maps the 401 to an APIError after clearing the token.
        }
        XCTAssertNil(store.token())
    }

    // MARK: - Sign-in

    func testSignInSavesToken() async throws {
        let store = InMemorySessionTokenStore()
        let transport = StubTransport { _ in
            var headerFields = HTTPFields()
            headerFields[.contentType] = "application/json"
            let json = signInJSON(token: "tok-signin")
            return (
                HTTPResponse(status: .ok, headerFields: headerFields),
                HTTPBody(Data(json.utf8))
            )
        }
        let client = APIClient(
            serverURL: baseURL,
            transport: transport,
            middleware: APIHeadersMiddleware(
                tokenProvider: { store.token() },
                clearToken: { store.clear(ifToken: $0) }
            )
        )
        let service = LiveAccountAccessService(api: client, tokenStore: store)
        let result = try await service.verifyEmailLink(token: "link-token", deviceName: nil)
        XCTAssertEqual(result.session.token, "tok-signin")
        XCTAssertEqual(store.token(), "tok-signin")
    }

    func testAppleSignInSavesToken() async throws {
        let store = InMemorySessionTokenStore()
        let transport = StubTransport { _ in
            var headerFields = HTTPFields()
            headerFields[.contentType] = "application/json"
            return (
                HTTPResponse(status: .ok, headerFields: headerFields),
                HTTPBody(Data(signInJSON(token: "tok-apple").utf8))
            )
        }
        let client = APIClient(
            serverURL: baseURL,
            transport: transport,
            middleware: APIHeadersMiddleware(
                tokenProvider: { store.token() },
                clearToken: { store.clear(ifToken: $0) }
            )
        )
        let service = LiveAccountAccessService(api: client, tokenStore: store)
        let credential = AppleSignInCredential(identityToken: "id-token", authorizationCode: nil, displayName: nil)
        let result = try await service.signInWithApple(credential: credential, nonce: "nonce", deviceName: nil)
        XCTAssertEqual(result.session.token, "tok-apple")
        XCTAssertEqual(store.token(), "tok-apple")
    }

    // MARK: - 401 handling

    private func respond401(
        operationID: String,
        body: String?,
        middleware: APIHeadersMiddleware,
        onSend: @escaping @Sendable () -> Void = {}
    ) async {
        let request = HTTPRequest(method: .post, scheme: "https", authority: "api.test", path: "/x")
        do {
            _ = try await middleware.intercept(
                request,
                body: nil,
                baseURL: baseURL,
                operationID: operationID
            ) { _, _, _ in
                onSend()
                return (HTTPResponse(status: .unauthorized), body.map { HTTPBody(Data($0.utf8)) })
            }
            XCTFail("Expected the middleware to throw on 401")
        } catch {
            // The middleware maps the 401 to an APIError.
        }
    }

    private func middleware(for store: InMemorySessionTokenStore) -> APIHeadersMiddleware {
        APIHeadersMiddleware(
            tokenProvider: { store.token() },
            clearToken: { store.clear(ifToken: $0) }
        )
    }

    func testSessionUnauthorizedBodyClearsToken() async {
        let store = InMemorySessionTokenStore(token: "tok-123")
        await respond401(
            operationID: "me_session_get",
            body: #"{"code":"unauthenticated","status":401,"errors":[]}"#,
            middleware: middleware(for: store)
        )
        XCTAssertNil(store.token())
    }

    func testExpiredEmailLinkKeepsSignedInToken() async {
        let store = InMemorySessionTokenStore(token: "tok-123")
        await respond401(
            operationID: "auth_email_verify",
            body: #"{"code":"unauthenticated","status":401,"errors":[{"field":"/token","code":"invalid_or_expired"}]}"#,
            middleware: middleware(for: store)
        )
        XCTAssertEqual(store.token(), "tok-123")
    }

    func testInvalidProviderTokenOnIdentityLinkKeepsToken() async {
        let store = InMemorySessionTokenStore(token: "tok-123")
        await respond401(
            operationID: "me_identities_link",
            body: #"{"code":"unauthenticated","status":401,"errors":[{"field":"/id_token","code":"expired"}]}"#,
            middleware: middleware(for: store)
        )
        XCTAssertEqual(store.token(), "tok-123")
    }

    func testLateUnauthorizedForOldTokenKeepsNewToken() async {
        let store = InMemorySessionTokenStore(token: "tok-old")
        // A new sign-in saves a new token while the old request is in flight.
        await respond401(
            operationID: "me_session_get",
            body: nil,
            middleware: middleware(for: store),
            onSend: { store.save("tok-new") }
        )
        XCTAssertEqual(store.token(), "tok-new")
    }

    func testClearIfTokenOnlyRemovesTheSameToken() {
        let store = InMemorySessionTokenStore(token: "tok-a")
        store.clear(ifToken: "tok-b")
        XCTAssertEqual(store.token(), "tok-a")
        store.clear(ifToken: "tok-a")
        XCTAssertNil(store.token())
    }

    // MARK: - Error text

    @MainActor
    func testErrorTextDoesNotShowTheToken() {
        var request = HTTPRequest(method: .get, scheme: "https", authority: "api.test", path: "/me")
        request.headerFields[HTTPField.Name("Authorization")!] = "Bearer tok-secret"
        let error = ClientError(
            operationID: "me_session_get",
            operationInput: "input",
            request: request,
            causeDescription: "Transport threw an error.",
            underlyingError: URLError(.notConnectedToInternet)
        )
        let snapshot = PhoneDeliverySnapshot(route: PhoneDeliveryRoute(screen: .e27), rows: [])
        let store = PhoneDeliveryStore(service: FixturePhoneDeliveryService(snapshot: snapshot))
        XCTAssertFalse(store.errorText(error).contains("tok-secret"))
    }

    // MARK: - Sign-out

    @MainActor
    func testSignOutClearsToken() async throws {
        let store = InMemorySessionTokenStore(token: "tok-123")
        let sessions = FakeAccountSessionService()
        let accountStore = AccountAccessStore(
            service: FakeAccountAccessService(),
            sessionService: sessions,
            tokenStore: store
        )
        let session = AccountSessionSummary(
            id: UUID(),
            deviceName: "iPhone",
            lastSeenAt: Date(),
            isCurrent: true
        )
        let ok = await accountStore.signOut(session)
        XCTAssertTrue(ok)
        XCTAssertNil(store.token())
    }
}

// MARK: - Test doubles

private struct StubTransport: ClientTransport {
    let respond: @Sendable (HTTPRequest) -> (HTTPResponse, HTTPBody?)

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        respond(request)
    }
}

private final class FakeAccountSessionService: AccountSessionService, @unchecked Sendable {
    func listSessions() async throws -> [AccountSessionSummary] { [] }
    func revokeSession(id: UUID) async throws {}
}

private struct FakeAccountAccessService: AccountAccessService {
    func startEmailLink(email: String) async throws -> EmailLinkResult {
        throw APIError.unexpected(status: 0)
    }

    func verifyEmailLink(token: String, deviceName: String?) async throws -> EmailSignInResult {
        throw APIError.unexpected(status: 0)
    }

    func createSignInNonce() async throws -> String {
        throw APIError.unexpected(status: 0)
    }

    func signInWithApple(
        credential: AppleSignInCredential,
        nonce: String,
        deviceName: String?
    ) async throws -> EmailSignInResult {
        throw APIError.unexpected(status: 0)
    }

    func listIdentities() async throws -> [AccountIdentity] { [] }

    func linkIdentity(
        provider: String,
        idToken: String?,
        nonce: String?,
        emailToken: String?,
        expectedEmail: String?
    ) async throws -> AccountIdentity {
        throw APIError.unexpected(status: 0)
    }

    func unlinkIdentity(id: UUID) async throws {}

    func listPasskeys() async throws -> [AccountPasskey] { [] }

    func deletePasskey(id: UUID) async throws {}
}

/// A sign-in answer as the server sends it (`LoginResponse`). The server sends times with
/// fractional seconds.
private func signInJSON(token: String) -> String {
    """
    {
      "user": {"id": "22222222-2222-2222-2222-222222222222", "display_name": "Sam Brewer",
               "contact_email": "sam@example.com"},
      "is_new_user": false,
      "account_hint": null,
      "session": {
        "id": "11111111-1111-1111-1111-111111111111",
        "client": "ios",
        "token": "\(token)",
        "csrf_token": null,
        "expires_at": "2027-01-01T00:00:00.123456Z"
      }
    }
    """
}
