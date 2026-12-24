@testable import Demleme
import Foundation
import Testing

private actor StubAccountAccessService: AccountAccessService {
    var identities = [
        AccountIdentity(id: UUID(), provider: "apple", label: nil, linkedAt: Date()),
        AccountIdentity(id: UUID(), provider: "email", label: "emma@example.com", linkedAt: Date()),
    ]
    var passkeys = [
        AccountPasskey(id: UUID(), name: "This iPad", createdAt: Date(), lastUsedAt: nil),
    ]
    var emailResult = EmailLinkResult(expiresIn: 900)
    var signInResult = EmailSignInResult(
        session: AccountSession(id: UUID(), token: "session-token", expiresAt: Date().addingTimeInterval(3600)),
        userID: UUID(),
        isNewUser: false,
        conflictingProviders: []
    )
    var startCalls = 0
    var listCalls = 0
    var failure: (any Error)?

    func setIdentities(_ value: [AccountIdentity]) {
        identities = value
    }

    func setSignInResult(_ value: EmailSignInResult) {
        signInResult = value
    }

    func setFailure(_ value: (any Error)?) {
        failure = value
    }

    func startEmailLink(email _: String) async throws -> EmailLinkResult {
        startCalls += 1
        if let failure { throw failure }
        return emailResult
    }

    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult {
        if let failure { throw failure }
        return signInResult
    }

    func listIdentities() async throws -> [AccountIdentity] {
        listCalls += 1
        if let failure { throw failure }
        return identities
    }

    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?,
        expectedEmail _: String?
    ) async throws -> AccountIdentity {
        throw AccountAccessServiceError.unreadableResponse
    }

    func unlinkIdentity(id: UUID) async throws {
        if let failure { throw failure }
        identities.removeAll { $0.id == id }
    }

    func listPasskeys() async throws -> [AccountPasskey] {
        if let failure { throw failure }
        return passkeys
    }

    func deletePasskey(id: UUID) async throws {
        if let failure { throw failure }
        passkeys.removeAll { $0.id == id }
    }
}

private actor StubAccountSessionService: AccountSessionService {
    var sessions: [AccountSessionSummary] = []
    var revokedIDs: [UUID] = []
    var listCalls = 0
    var failure: (any Error)?

    func setSessions(_ value: [AccountSessionSummary]) {
        sessions = value
    }

    func setFailure(_ value: (any Error)?) {
        failure = value
    }

    func listSessions() async throws -> [AccountSessionSummary] {
        listCalls += 1
        if let failure { throw failure }
        return sessions
    }

    func revokeSession(id: UUID) async throws {
        if let failure { throw failure }
        revokedIDs.append(id)
        sessions.removeAll { $0.id == id }
    }
}

@MainActor
struct AccountAccessStoreTests {
    @Test func validEmailStartsTheContractRequest() async {
        let service = StubAccountAccessService()
        let store = AccountAccessStore(service: service)

        let saved = await store.startEmailLink(email: "  emma@example.com  ")

        #expect(saved)
        #expect(store.linkResult?.expiresIn == 900)
        #expect(store.failure == nil)
        #expect(await service.startCalls == 1)
    }

    @Test func malformedEmailDoesNotCallTheService() async {
        let service = StubAccountAccessService()
        let store = AccountAccessStore(service: service)

        let saved = await store.startEmailLink(email: "missing-domain")

        #expect(!saved)
        #expect(await service.startCalls == 0)
    }

    @Test func verificationPreservesAccountConflictHint() async {
        let service = StubAccountAccessService()
        await service.setSignInResult(EmailSignInResult(
            session: AccountSession(id: UUID(), token: "token", expiresAt: Date()),
            userID: UUID(),
            isNewUser: false,
            conflictingProviders: ["apple"]
        ))
        let store = AccountAccessStore(service: service)

        let verified = await store.verifyEmailLink(token: "email-token", deviceName: "iPad")

        #expect(verified)
        #expect(store.signInResult?.conflictingProviders == ["apple"])
        // The app tells the user after the sign-in screen is gone, until the user closes it.
        #expect(store.accountHint == ["apple"])
        store.dismissAccountHint()
        #expect(store.accountHint == nil)
    }

    @Test func expiredLinkTokenIsRejectedAsUnauthenticated() async {
        let service = StubAccountAccessService()
        await service.setFailure(APIError.problem(
            code: "unauthenticated",
            status: 401,
            requestId: "req-expired",
            title: nil
        ))
        let store = AccountAccessStore(service: service)

        let verified = await store.verifyEmailLink(token: "stale-token", deviceName: "iPad")

        #expect(!verified)
        #expect(store.failure == .unauthenticated(requestID: "req-expired"))
        #expect(store.signInResult == nil)
    }

    @Test func sameEmailOnAnotherAccountKeepsEveryConflictHint() async {
        let service = StubAccountAccessService()
        await service.setSignInResult(EmailSignInResult(
            session: AccountSession(id: UUID(), token: "token", expiresAt: Date()),
            userID: UUID(),
            isNewUser: false,
            conflictingProviders: ["apple", "google"]
        ))
        let store = AccountAccessStore(service: service)

        let verified = await store.verifyEmailLink(token: "email-token", deviceName: "iPad")

        #expect(verified)
        #expect(store.failure == nil)
        #expect(store.signInResult?.conflictingProviders == ["apple", "google"])
    }

    @Test func sameEmailConflictErrorMapsToConflict() async {
        let service = StubAccountAccessService()
        await service.setFailure(APIError.problem(
            code: "conflict",
            status: 409,
            requestId: "req-conflict",
            title: nil
        ))
        let store = AccountAccessStore(service: service)

        let saved = await store.startEmailLink(email: "emma@example.com")

        #expect(!saved)
        #expect(store.linkResult == nil)
        #expect(store.failure == .conflict(requestID: "req-conflict"))
    }

    @Test func lastIdentityCannotBeRemoved() async {
        let service = StubAccountAccessService()
        let onlyIdentity = AccountIdentity(id: UUID(), provider: "apple", label: nil, linkedAt: Date())
        await service.setIdentities([onlyIdentity])
        let store = AccountAccessStore(service: service)
        await store.loadMethods()

        let removed = await store.unlink(onlyIdentity)

        #expect(!removed)
        #expect(store.identities == [onlyIdentity])
    }

    @Test func unlinkWithAnOldSessionAsksForANewSignIn() async {
        let service = StubAccountAccessService()
        let store = AccountAccessStore(service: service)
        await store.loadMethods()
        await service.setFailure(APIError.problem(code: "step_up_required", status: 403, requestId: nil, title: nil))

        let removed = await store.unlink(store.identities[0])

        #expect(!removed)
        #expect(store.needsRecentSignIn)
        #expect(store.failure == nil)
        #expect(store.identities.count == 2)
    }

    @Test func stepUpFailureMapsToForbidden() async {
        let service = StubAccountAccessService()
        await service.setFailure(APIError.problem(
            code: "step_up_required",
            status: 403,
            requestId: "req-step-up",
            title: nil
        ))
        let store = AccountAccessStore(service: service)

        await store.loadMethods()

        #expect(store.failure == .forbidden(requestID: "req-step-up"))
    }

    @Test func signOutRevokesTheSessionAndMarksSignedOut() async {
        let service = StubAccountAccessService()
        let sessionService = StubAccountSessionService()
        let currentID = UUID()
        await sessionService.setSessions([
            AccountSessionSummary(
                id: currentID,
                deviceName: "iPhone",
                lastSeenAt: Date(),
                isCurrent: true
            ),
        ])
        let store = AccountAccessStore(service: service, sessionService: sessionService)

        await store.loadSessions()
        #expect(store.sessions.count == 1)
        #expect(!store.isSignedOut)

        let signedOut = await store.signOut(store.sessions[0])
        let revoked = await sessionService.revokedIDs

        #expect(signedOut)
        #expect(store.isSignedOut)
        #expect(store.sessions.isEmpty)
        #expect(revoked == [currentID])
    }

    @Test func retryOnSessionsOnlyReloadsSessionsNotMethods() async {
        let service = StubAccountAccessService()
        let sessionService = StubAccountSessionService()
        await sessionService.setFailure(APIError.problem(code: "unavailable", status: 503, requestId: nil, title: nil))
        let store = AccountAccessStore(service: service, sessionService: sessionService)

        await store.reload(sections: AccountAccessSection.sessionsOnly)
        #expect(store.failure != nil)

        await sessionService.setFailure(nil)
        await store.reload(sections: AccountAccessSection.sessionsOnly)

        #expect(store.failure == nil)
        #expect(await sessionService.listCalls == 2)
        #expect(await service.listCalls == 0)
    }
}
