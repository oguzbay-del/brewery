@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private let serverURL = URL(string: "https://api.example.test")!

private func client(_ transport: any ClientTransport, tokens: InMemorySessionTokenStore) -> APIClient {
    APIClient(
        serverURL: serverURL,
        transport: transport,
        middleware: APIHeadersMiddleware(
            tokenProvider: { tokens.token() },
            clearToken: { tokens.clear(ifToken: $0) }
        )
    )
}

private func answer(_ status: HTTPResponse.Status, _ json: String, type: String = "application/json")
    -> (HTTPResponse, HTTPBody?) {
    var response = HTTPResponse(status: status)
    response.headerFields[.contentType] = type
    return (response, HTTPBody(json))
}

/// A server that deletes a passkey only with the token of the second step.
private actor StepUpTransport: ClientTransport {
    /// Operation and `Authorization` header of each request.
    private(set) var calls: [String] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let authorization = request.headerFields[.authorization] ?? "none"
        calls.append("\(operationID) \(authorization)")
        switch operationID {
        case "me_identities_list":
            return answer(.ok, #"{"items":[]}"#)
        case "me_passkeys_list":
            return answer(.ok, """
            [{"id":"0192f1c0-7a3b-7000-8000-00000000001a","name":"iPad","last_used_at":null,\
            "created_at":"2026-11-14T10:00:00Z"}]
            """)
        case "me_stepup_start":
            return answer(.ok, """
            {"challenge_id":"0192f1c0-7a3b-7000-8000-00000000001b","expires_at":"2026-11-14T10:05:00Z",\
            "options":{"publicKey":{"challenge":"AQID","rpId":"app.gristora.test","allowCredentials":[]}}}
            """)
        case "me_stepup_finish":
            return answer(.ok, """
            {"step_up_at":"2026-11-14T10:01:00Z","session":{"id":"0192f1c0-7a3b-7000-8000-00000000001c",\
            "client":"ios","token":"new","csrf_token":null,"expires_at":"2027-02-12T10:00:00Z"}}
            """)
        default:
            if authorization == "Bearer new" { return (HTTPResponse(status: .noContent), nil) }
            return answer(.forbidden, """
            {"type":"/errors/step_up_required","title":"Second step","status":403,"code":"step_up_required",\
            "request_id":"r","errors":[{"field":"/","code":"passkey_required"}]}
            """, type: "application/problem+json")
        }
    }
}

@MainActor
private final class AssertingCeremonies: SignInCeremonies {
    func appleCredential(rawNonce _: String) async throws -> AppleSignInCredential {
        throw SignInCeremonyError.failed
    }

    func createPasskey(_: PasskeyCeremony) async throws -> PasskeyRegistrationAnswer {
        throw SignInCeremonyError.failed
    }

    func assertPasskey(_: PasskeyCeremony) async throws -> PasskeyAssertionAnswer {
        PasskeyAssertionAnswer(
            credentialID: Data([3]),
            authenticatorData: Data(),
            clientDataJSON: Data(),
            signature: Data(),
            userID: Data()
        )
    }
}

private struct LinkService: AccountAccessService {
    func startEmailLink(email _: String) async throws -> EmailLinkResult { .init(expiresIn: 1) }
    func verifyEmailLink(token: String, deviceName _: String?) async throws -> EmailSignInResult {
        EmailSignInResult(
            session: AccountSession(id: UUID(), token: token, expiresAt: .now),
            userID: UUID(),
            isNewUser: false,
            conflictingProviders: []
        )
    }

    func listIdentities() async throws -> [AccountIdentity] { [] }
    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?,
        expectedEmail _: String?
    ) async throws -> AccountIdentity { throw AccountAccessServiceError.unsupported }
    func unlinkIdentity(id _: UUID) async throws {}
    func listPasskeys() async throws -> [AccountPasskey] { [] }
    func deletePasskey(id _: UUID) async throws {}
}

private struct RevokingSessionService: AccountSessionService {
    func listSessions() async throws -> [AccountSessionSummary] { [] }
    func revokeSession(id _: UUID) async throws {}
}

@MainActor
struct SessionChangeTests {
    // MARK: - Second step

    @Test func passkeyRemovalDoesTheSecondStepAndRetriesWithTheNewToken() async throws {
        let transport = StepUpTransport()
        let tokens = InMemorySessionTokenStore(token: "old")
        var endedCount = 0
        let store = AccountAccessStore(
            service: LiveAccountAccessService(api: client(transport, tokens: tokens), tokenStore: tokens),
            tokenStore: tokens,
            onSessionEnded: { _ in endedCount += 1 }
        )
        await store.loadMethods()
        let passkey = try #require(store.passkeys.first)

        let removed = await store.removePasskey(passkey, ceremonies: AssertingCeremonies())

        #expect(removed)
        #expect(store.passkeys.isEmpty)
        #expect(tokens.token() == "new")
        #expect(await Array(transport.calls.suffix(4)) == [
            "me_passkeys_delete Bearer old",
            "me_stepup_start Bearer old",
            "me_stepup_finish Bearer old",
            "me_passkeys_delete Bearer new"
        ])
        // A replacement token is the same user: the screens stay.
        #expect(endedCount == 0)
        #expect(!store.isSignedOut)
    }

    // MARK: - End of the session

    @Test func signOutOfThisDeviceSendsTheSignal() async {
        let tokens = InMemorySessionTokenStore(token: "old")
        var endedCount = 0
        let store = AccountAccessStore(
            service: LinkService(),
            sessionService: RevokingSessionService(),
            tokenStore: tokens,
            onSessionEnded: { _ in endedCount += 1 }
        )
        let other = AccountSessionSummary(id: UUID(), deviceName: "Mac", lastSeenAt: .now, isCurrent: false)
        let current = AccountSessionSummary(id: UUID(), deviceName: "iPad", lastSeenAt: .now, isCurrent: true)

        #expect(await store.signOut(other))
        #expect(endedCount == 0)
        #expect(tokens.token() == "old")

        #expect(await store.signOut(current))
        #expect(endedCount == 1)
        #expect(tokens.token() == nil)
    }

    @Test func monitorKeepsTheGenerationUntilTheNextSignIn() {
        let monitor = SessionMonitor()

        monitor.sessionEnded(notice: "Deleted")
        monitor.sessionEnded()
        #expect(monitor.isSignedOut)
        #expect(monitor.notice == "Deleted")
        #expect(monitor.generation == 0)

        monitor.sessionStarted()
        #expect(!monitor.isSignedOut)
        #expect(monitor.notice == nil)
        #expect(monitor.generation == 1)
    }

    @Test func clearedTokenOpensTheGateButANewerTokenWins() async {
        let signedOut = SessionMonitor()
        await SessionMonitor.tokenCleared(monitor: signedOut, store: InMemorySessionTokenStore()).value
        #expect(signedOut.isSignedOut)

        let replaced = SessionMonitor()
        await SessionMonitor.tokenCleared(monitor: replaced, store: InMemorySessionTokenStore(token: "new")).value
        #expect(!replaced.isSignedOut)
    }

    @Test func clearReportsIfItRemovedTheToken() {
        let tokens = InMemorySessionTokenStore(token: "new")
        #expect(!tokens.clear(ifToken: "old"))
        #expect(tokens.token() == "new")
        #expect(tokens.clear(ifToken: "new"))
        #expect(tokens.token() == nil)
    }

    // MARK: - E-mail link

    @Test func linkWithoutASessionIsVerifiedAtOnce() async {
        let store = AccountAccessStore(service: LinkService(), tokenStore: InMemorySessionTokenStore())

        #expect(await store.receiveLink(token: "link"))
        #expect(store.signInResult?.session.token == "link")
        #expect(store.pendingLinkToken == nil)
    }

    @Test func linkWithASessionWaitsForTheConfirmation() async {
        let store = AccountAccessStore(service: LinkService(), tokenStore: InMemorySessionTokenStore(token: "old"))

        #expect(await !store.receiveLink(token: "link"))
        #expect(store.signInResult == nil)
        #expect(store.pendingLinkToken == "link")

        store.discardPendingLink()
        #expect(store.pendingLinkToken == nil)
        #expect(store.signInResult == nil)

        #expect(await store.confirmLink(token: "link"))
        #expect(store.signInResult?.session.token == "link")
    }
}
