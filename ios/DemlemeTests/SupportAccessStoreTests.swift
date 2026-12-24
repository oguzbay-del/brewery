@testable import Demleme
import Foundation
import Testing

private actor StubSupportAccessService: SupportAccessService {
    private var grants: [SupportGrant] = []
    private var failure: (any Error)?
    private(set) var createdHours: [Int] = []

    init(grants: [SupportGrant] = [], failure: (any Error)? = nil) {
        self.grants = grants
        self.failure = failure
    }

    func history() async throws -> SupportAccessHistory {
        if let failure { throw failure }
        return SupportAccessHistory(grants: grants, actions: [])
    }

    func createGrant(hours: Int, requestID: UUID?) async throws {
        if let failure { throw failure }
        createdHours.append(hours)
        grants.append(SupportAccessTestData.grant(endsAt: Date(timeIntervalSinceNow: 3_600), requestID: requestID))
    }

    func revokeGrant(id: UUID) async throws {
        if let failure { throw failure }
        grants.removeAll { $0.id == id }
    }
}

private enum SupportAccessTestData {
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
}
