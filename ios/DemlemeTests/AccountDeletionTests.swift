@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private let pendingJSON = """
{"id":"0192f1c0-7a3b-7000-8000-00000000000a","requested_at":"2026-11-23T10:00:00Z",\
"purge_at":"2026-12-23T10:00:00.123456Z","status":"pending","restored_at":null}
"""

private func problemJSON(status: Int, code: String, issue: String) -> String {
    """
    {"type":"/errors/\(code)","title":"Problem","status":\(status),"code":"\(code)","request_id":"r",\
    "errors":[{"field":"/","code":"\(issue)"}]}
    """
}

/// Gives the same answer to each request and keeps the operation and the idempotency key.
private actor DeletionTransport: ClientTransport {
    private let status: HTTPResponse.Status
    private let json: String
    private(set) var operations: [String] = []
    private(set) var keys: [String?] = []

    init(status: HTTPResponse.Status = .ok, json: String) {
        self.status = status
        self.json = json
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        operations.append(operationID)
        keys.append(request.headerFields[HTTPField.Name("Idempotency-Key")!])
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = status.code < 400 ? "application/json" : "application/problem+json"
        return (response, HTTPBody(json))
    }
}

struct LiveAccountDeletionServiceTests {
    private func service(_ transport: DeletionTransport) throws -> LiveAccountDeletionService {
        let tokens = InMemorySessionTokenStore(token: "token")
        return try LiveAccountDeletionService(api: APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport,
            middleware: APIHeadersMiddleware(
                tokenProvider: { tokens.token() },
                clearToken: { tokens.clear(ifToken: $0) }
            )
        ))
    }

    @Test func noRequestIsANullBody() async throws {
        let deletion = try await service(DeletionTransport(json: "null")).current()
        #expect(deletion == nil)
    }

    @Test func readsAPendingRequest() async throws {
        let transport = DeletionTransport(json: pendingJSON)
        let deletion = try #require(try await service(transport).current())
        #expect(deletion.isPending)
        #expect(deletion.purgeAt > deletion.requestedAt)
        #expect(await transport.operations == ["account_deletion_get"])
    }

    @Test func requestSendsTheIdempotencyKey() async throws {
        let transport = DeletionTransport(json: pendingJSON)
        let key = "0192f1c0-7a3b-7000-8000-0000000000aa"
        let deletion = try await service(transport).request(idempotencyKey: key)
        #expect(deletion.isPending)
        #expect(await transport.operations == ["account_deletion_request"])
        #expect(await transport.keys == [key])
    }

    @Test func fieldIssuesNameTheRefusal() async throws {
        let admin = DeletionTransport(
            status: .conflict,
            json: problemJSON(status: 409, code: "conflict", issue: "last_admin")
        )
        await #expect(throws: AccountDeletionProblem.lastAdmin) {
            try await service(admin).request(idempotencyKey: "k")
        }
        let passkey = DeletionTransport(
            status: .forbidden,
            json: problemJSON(status: 403, code: "step_up_required", issue: "passkey_enrollment_required")
        )
        await #expect(throws: AccountDeletionProblem.passkeyNeeded) {
            try await service(passkey).request(idempotencyKey: "k")
        }
        let ended = DeletionTransport(
            status: .conflict,
            json: problemJSON(status: 409, code: "conflict", issue: "grace_period_ended")
        )
        await #expect(throws: AccountDeletionProblem.gracePeriodEnded) {
            try await service(ended).cancel()
        }
    }

    @Test func cancelWithoutARequestIsNothingPending() async throws {
        let transport = DeletionTransport(
            status: .notFound,
            json: #"{"type":"/errors/not_found","title":"Not found","status":404,"code":"not_found","request_id":"r"}"#
        )
        await #expect(throws: AccountDeletionProblem.nothingPending) {
            try await service(transport).cancel()
        }
        #expect(await transport.operations == ["account_deletion_cancel"])
    }
}

private let pending = AccountDeletion(requestedAt: .now, purgeAt: .now.addingTimeInterval(86400), status: "pending")

private actor FakeDeletionService: AccountDeletionService {
    private var errors: [any Error]
    private var stored: AccountDeletion?
    private(set) var keys: [String] = []

    init(stored: AccountDeletion? = nil, errors: [any Error] = []) {
        self.stored = stored
        self.errors = errors
    }

    func current() async throws -> AccountDeletion? { stored }

    func request(idempotencyKey: String) async throws -> AccountDeletion {
        keys.append(idempotencyKey)
        if !errors.isEmpty { throw errors.removeFirst() }
        return pending
    }

    func cancel() async throws -> AccountDeletion {
        if !errors.isEmpty { throw errors.removeFirst() }
        return AccountDeletion(requestedAt: pending.requestedAt, purgeAt: pending.purgeAt, status: "cancelled")
    }
}

/// An account with or without a passkey. It counts the second steps.
private actor FakeAccountService: AccountAccessService {
    private let hasPasskey: Bool
    private(set) var stepUps = 0

    init(hasPasskey: Bool) {
        self.hasPasskey = hasPasskey
    }

    func startEmailLink(email _: String) async throws -> EmailLinkResult { .init(expiresIn: 1) }
    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult {
        throw AccountAccessServiceError.unsupported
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
    func listPasskeys() async throws -> [AccountPasskey] {
        hasPasskey ? [AccountPasskey(id: UUID(), name: "iPad", createdAt: .now, lastUsedAt: nil)] : []
    }

    func deletePasskey(id _: UUID) async throws {}
    func startStepUp() async throws -> PasskeyCeremony {
        PasskeyCeremony(
            challengeID: "c",
            relyingPartyID: "app.gristora.test",
            challenge: Data([1]),
            userID: Data(),
            userName: "",
            allowedCredentialIDs: []
        )
    }

    func finishStepUp(challengeID _: String, answer _: PasskeyAssertionAnswer) async throws {
        stepUps += 1
    }
}

@MainActor
private final class DeletionCeremonies: SignInCeremonies {
    func appleCredential(rawNonce _: String) async throws -> AppleSignInCredential {
        throw SignInCeremonyError.failed
    }

    func createPasskey(_: PasskeyCeremony) async throws -> PasskeyRegistrationAnswer {
        throw SignInCeremonyError.failed
    }

    func assertPasskey(_: PasskeyCeremony) async throws -> PasskeyAssertionAnswer {
        PasskeyAssertionAnswer(
            credentialID: Data(),
            authenticatorData: Data(),
            clientDataJSON: Data(),
            signature: Data(),
            userID: Data()
        )
    }
}

@MainActor
struct AccountDeletionStoreTests {
    private let stepUp = APIError.problem(code: "step_up_required", status: 403, requestId: nil, title: nil)

    /// The notices that the store sent to the sign-in screen.
    @MainActor
    private final class Notices {
        var values: [String?] = []
    }

    private func makeStore(
        _ service: FakeDeletionService,
        account: FakeAccountService = FakeAccountService(hasPasskey: true),
        tokens: InMemorySessionTokenStore = InMemorySessionTokenStore(token: "token"),
        notices: Notices = Notices()
    ) -> AccountDeletionStore {
        let access = AccountAccessStore(
            service: account,
            tokenStore: tokens,
            onSessionEnded: { notices.values.append($0) }
        )
        return AccountDeletionStore(access: access, service: service)
    }

    @Test func requestDoesTheSecondStepThenSignsOut() async {
        let service = FakeDeletionService(errors: [stepUp])
        let account = FakeAccountService(hasPasskey: true)
        let tokens = InMemorySessionTokenStore(token: "token")
        let notices = Notices()
        let store = makeStore(service, account: account, tokens: tokens, notices: notices)
        await store.load()
        #expect(store.phase == .ready(nil))

        let ok = await store.request(ceremonies: DeletionCeremonies()) { _ in "notice" }

        #expect(ok)
        #expect(store.pending == pending)
        #expect(await account.stepUps == 1)
        // The server refused the first key, so the second try has a new one.
        #expect(await Set(service.keys).count == 2)
        #expect(tokens.token() == nil)
        #expect(notices.values == ["notice"])
    }

    @Test func requestWithoutAPasskeyAsksForANewSignIn() async {
        let tokens = InMemorySessionTokenStore(token: "token")
        let store = makeStore(
            FakeDeletionService(errors: [stepUp]),
            account: FakeAccountService(hasPasskey: false),
            tokens: tokens
        )
        await store.load()

        let ok = await store.request(ceremonies: DeletionCeremonies()) { _ in "" }

        #expect(!ok)
        #expect(store.access.needsRecentSignIn)
        #expect(tokens.token() == "token")
    }

    @Test func theLastAdministratorKeepsTheSession() async {
        let tokens = InMemorySessionTokenStore(token: "token")
        let notices = Notices()
        let store = makeStore(
            FakeDeletionService(errors: [AccountDeletionProblem.lastAdmin]),
            tokens: tokens,
            notices: notices
        )
        await store.load()

        let ok = await store.request(ceremonies: DeletionCeremonies()) { _ in "" }

        #expect(!ok)
        #expect(store.problem == .lastAdmin)
        #expect(tokens.token() == "token")
        #expect(notices.values.isEmpty)
    }

    @Test func aNewTryAfterALostAnswerKeepsTheKey() async {
        let service = FakeDeletionService(errors: [URLError(.networkConnectionLost)])
        let store = makeStore(service)
        await store.load()

        #expect(await !store.request(ceremonies: DeletionCeremonies()) { _ in "" })
        #expect(await store.request(ceremonies: DeletionCeremonies()) { _ in "" })

        #expect(await service.keys.count == 2)
        #expect(await Set(service.keys).count == 1)
    }

    @Test func cancelEndsThePendingState() async {
        let store = makeStore(FakeDeletionService(stored: pending))
        await store.load()
        #expect(store.pending == pending)

        #expect(await store.cancel())

        #expect(store.pending == nil)
        #expect(!store.isBusy)
    }

    @Test func cancelWithoutARequestShowsTheReason() async {
        let store = makeStore(FakeDeletionService(
            stored: pending,
            errors: [AccountDeletionProblem.nothingPending]
        ))
        await store.load()

        #expect(await !store.cancel())

        #expect(store.problem == .nothingPending)
        #expect(store.phase == .ready(nil))
    }
}

struct AccountDeletionTextTests {
    @Test func everyTextIsInTheCatalog() {
        for locale in KatalogLocale.allCases {
            let text = AccountDeletionText(locale: locale)
            let problems: [AccountDeletionProblem] = [
                .lastAdmin, .passkeyNeeded, .gracePeriodEnded, .nothingPending
            ]
            let values = [
                text.title, text.intro, text.pendingTitle, text.requestedAt, text.purgeAt, text.cancel,
                text.confirmTitle, text.confirmBody, text.keep, text.loadFailed, text.actionFailed,
                text.signInAgain, text.ceremonyFailed, text.retry, text.signedOutNotice(pending)
            ] + problems.map(text.problem)
            #expect(values.allSatisfy { !$0.isEmpty && !$0.hasPrefix("account.") })
            #expect(!text.signedOutNotice(pending).contains("{date}"))
        }
    }
}
