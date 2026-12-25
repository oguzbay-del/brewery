@testable import Demleme
import Foundation
import Testing

private actor StubSupportAccessService: SupportAccessService {
    private var grants: [SupportGrant] = []
    private var failure: (any Error)?
    /// The server asks for the second step until `finishStepUp`.
    private var needsStepUp: Bool
    private let hasPasskey: Bool
    private(set) var createdHours: [Int] = []
    private(set) var createCalls = 0

    init(
        grants: [SupportGrant] = [],
        failure: (any Error)? = nil,
        needsStepUp: Bool = false,
        hasPasskey: Bool = true
    ) {
        self.grants = grants
        self.failure = failure
        self.needsStepUp = needsStepUp
        self.hasPasskey = hasPasskey
    }

    func history() async throws -> SupportAccessHistory {
        if let failure { throw failure }
        return SupportAccessHistory(grants: grants, actions: [])
    }

    func createGrant(hours: Int, requestID: UUID?) async throws {
        createCalls += 1
        if let failure { throw failure }
        if needsStepUp { throw SupportAccessTestData.stepUpRequired }
        createdHours.append(hours)
        grants.append(SupportAccessTestData.grant(endsAt: Date(timeIntervalSinceNow: 3_600), requestID: requestID))
    }

    func revokeGrant(id: UUID) async throws {
        if let failure { throw failure }
        grants.removeAll { $0.id == id }
    }

    func startStepUp() async throws -> PasskeyCeremony {
        guard hasPasskey else {
            throw APIError.problem(code: "conflict", status: 409, requestId: nil, title: nil)
        }
        return PasskeyCeremony(
            challengeID: "c1",
            relyingPartyID: "app.gristora.test",
            challenge: Data([1]),
            userID: Data(),
            userName: "",
            allowedCredentialIDs: []
        )
    }

    func finishStepUp(challengeID _: String, answer _: PasskeyAssertionAnswer) async throws {
        needsStepUp = false
    }
}

private enum SupportAccessTestData {
    static let stepUpRequired = APIError.problem(
        code: "step_up_required",
        status: 403,
        requestId: nil,
        title: nil
    )

    static let answer = PasskeyAssertionAnswer(
        credentialID: Data(),
        authenticatorData: Data(),
        clientDataJSON: Data(),
        signature: Data(),
        userID: Data()
    )

    static func grant(endsAt: Date, revokedAt: Date? = nil, requestID: UUID? = nil) -> SupportGrant {
        SupportGrant(
            id: UUID(),
            startsAt: Date(timeIntervalSince1970: 0),
            endsAt: endsAt,
            revokedAt: revokedAt,
            requestId: requestID,
            emergency: false
        )
    }
}

@MainActor
struct SupportAccessStoreTests {
    @Test func grantExpiresAtItsEndTime() {
        let end = Date(timeIntervalSince1970: 1_000)
        let grant = SupportAccessTestData.grant(endsAt: end)

        #expect(grant.state(at: end.addingTimeInterval(-1)) == .active)
        #expect(grant.state(at: end) == .expired)
    }

    @Test func revokedGrantStaysRevoked() {
        let grant = SupportAccessTestData.grant(endsAt: .distantFuture, revokedAt: Date())

        #expect(grant.state(at: Date()) == .revoked)
    }

    @Test func emptyHistoryIsReady() async {
        let store = SupportAccessStore(service: StubSupportAccessService())

        await store.load()

        #expect(store.phase == .ready(SupportAccessHistory(grants: [], actions: [])))
    }

    @Test func grantAndRevokeReadTheHistoryAgain() async throws {
        let service = StubSupportAccessService()
        let store = SupportAccessStore(service: service)
        await store.load()

        await store.grant(hours: 24, requestID: nil)

        #expect(await service.createdHours == [24])
        guard case let .ready(history) = store.phase else {
            Issue.record("not ready")
            return
        }
        let grant = try #require(history.grants.first)

        await store.revoke(id: grant.id)

        #expect(store.phase == .ready(SupportAccessHistory(grants: [], actions: [])))
    }

    @Test func missingPermissionIsForbidden() async {
        let error = APIError.problem(code: "forbidden", status: 403, requestId: "r1", title: nil)
        let store = SupportAccessStore(service: StubSupportAccessService(failure: error))

        await store.load()

        #expect(store.phase == .failed(.forbidden(requestID: "r1")))
    }

    @Test func stepUpAnswerIsItsOwnFailure() async {
        let error = APIError.problem(code: "step_up_required", status: 403, requestId: nil, title: nil)
        let store = SupportAccessStore(service: StubSupportAccessService(failure: error))

        await store.grant(hours: 72, requestID: nil)

        #expect(store.actionFailure == .stepUpRequired)
        #expect(!store.isSaving)
    }

    @Test func passkeyCheckGivesTheAccessOnTheSecondTry() async {
        let service = StubSupportAccessService(needsStepUp: true)
        let store = SupportAccessStore(service: service)

        let given = await store.grant(hours: 72, requestID: nil) { _ in SupportAccessTestData.answer }

        #expect(given)
        #expect(store.actionFailure == nil)
        #expect(await service.createCalls == 2)
        #expect(await service.createdHours == [72])
    }

    @Test func canceledPasskeyCheckGivesNoAccess() async {
        let service = StubSupportAccessService(needsStepUp: true)
        let store = SupportAccessStore(service: service)
        let requestID = UUID()

        let given = await store.grant(hours: 72, requestID: requestID) { _ in throw SignInCeremonyError.canceled }

        #expect(!given)
        #expect(store.actionFailure == .stepUpRequired)
        #expect(store.failureRequestID == requestID)
        #expect(await service.createdHours.isEmpty)
    }

    @Test func userWithoutPasskeyMustSignInAgain() async {
        let service = StubSupportAccessService(needsStepUp: true, hasPasskey: false)
        let store = SupportAccessStore(service: service)

        await store.grant(hours: 72, requestID: nil) { _ in SupportAccessTestData.answer }

        #expect(store.actionFailure == .stepUpRequired)
        #expect(await service.createCalls == 1)
    }

    @Test func activeGrantIsTheOpenOneThatEndsLast() async {
        let now = Date(timeIntervalSince1970: 10_000)
        let expired = SupportAccessTestData.grant(endsAt: now)
        let revoked = SupportAccessTestData.grant(endsAt: now.addingTimeInterval(900), revokedAt: now)
        let short = SupportAccessTestData.grant(endsAt: now.addingTimeInterval(60))
        let long = SupportAccessTestData.grant(endsAt: now.addingTimeInterval(600), requestID: UUID())
        let store = SupportAccessStore(
            service: StubSupportAccessService(grants: [expired, revoked, short, long])
        )
        #expect(store.activeGrant(at: now) == nil)
        #expect(!store.canGrant)

        await store.load()

        #expect(store.canGrant)
        #expect(store.activeGrant(at: now) == long)
        #expect(store.activeGrant(at: long.endsAt) == nil)
    }

    @Test func userWithoutPermissionCannotGrant() async {
        let error = APIError.problem(code: "forbidden", status: 403, requestId: nil, title: nil)
        let store = SupportAccessStore(service: StubSupportAccessService(failure: error))

        await store.load()

        #expect(!store.canGrant)
    }

    @Test func accessTextIsInBothLanguages() {
        #expect(Set(SupportAccessText.english.keys) == Set(SupportAccessText.turkish.keys))
        #expect(!SupportAccessText.until(Date(), locale: .tr).contains("{time}"))
    }
}
