import Foundation
import HTTPTypes
import OpenAPIRuntime
import Synchronization
import XCTest
@testable import Demleme

final class SessionTokenStoreTests: XCTestCase {
    private let baseURL = URL(string: "https://api.test")!

    // MARK: - Middleware

    func testAuthorizationHeaderSentWhenTokenExists() async throws {
        let store = InMemorySessionTokenStore(token: "tok-123")
        let middleware = APIHeadersMiddleware(
            tokenProvider: { store.token() },
            clearToken: { store.clear() }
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
            clearToken: { store.clear() }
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
            clearToken: { store.clear() }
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
            let json = """
            {
              "is_new_user": false,
              "session": {
                "expires_at": "2027-01-01T00:00:00Z",
                "id": "11111111-1111-1111-1111-111111111111",
                "token": "tok-signin"
              },
              "user": {
                "id": "22222222-2222-2222-2222-222222222222"
              }
            }
            """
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
                clearToken: { store.clear() }
            )
        )
        let service = LiveAccountAccessService(api: client, tokenStore: store)
        let result = try await service.verifyEmailLink(token: "link-token", deviceName: nil)
        XCTAssertEqual(result.session.token, "tok-signin")
        XCTAssertEqual(store.token(), "tok-signin")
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
        emailToken: String?
    ) async throws -> AccountIdentity {
        throw APIError.unexpected(status: 0)
    }

    func unlinkIdentity(id: UUID) async throws {}

    func listPasskeys() async throws -> [AccountPasskey] { [] }

    func deletePasskey(id: UUID) async throws {}
}
