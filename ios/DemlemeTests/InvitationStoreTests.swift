@testable import Demleme
import Foundation
import Testing

private actor StubInvitationService: InvitationService {
    var failure: (any Error)?
    private(set) var calls = 0
    let result = InvitationAcceptance(
        workspaceID: UUID(),
        memberID: UUID(),
        roleID: UUID(),
        scopeKind: nil,
        scopeID: nil
    )

    func setFailure(_ value: (any Error)?) {
        failure = value
    }

    func accept(token _: String) async throws -> InvitationAcceptance {
        calls += 1
        if let failure { throw failure }
        return result
    }
}

@MainActor
struct InvitationStoreTests {
    @Test func acceptsADeepLinkToken() async {
        let service = StubInvitationService()
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: " invitation-token ")

        #expect(accepted)
        #expect(store.acceptance != nil)
        #expect(await service.calls == 1)
    }

    @Test func blankTokenDoesNotCallTheService() async {
        let service = StubInvitationService()
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "  ")

        #expect(!accepted)
        #expect(await service.calls == 0)
    }

    @Test func expiredOrMissingInvitationMapsToConflict() async {
        let service = StubInvitationService()
        await service.setFailure(APIError.problem(
            code: "not_found",
            status: 404,
            requestId: "req-invite",
            title: nil
        ))
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "expired")

        #expect(!accepted)
        #expect(store.failure == .conflict(requestID: "req-invite"))
    }

    @Test func acceptSuccessSetsAcceptanceAndClearsFailure() async {
        let service = StubInvitationService()
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "invitation-token")

        #expect(accepted)
        #expect(store.acceptance != nil)
        #expect(store.failure == nil)
        #expect(!store.isAccepting)
    }

    @Test func acceptFailureSetsFailureAndLeavesAcceptanceNil() async {
        let service = StubInvitationService()
        await service.setFailure(APIError.problem(
            code: "not_found",
            status: 404,
            requestId: "req-fail",
            title: nil
        ))
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "invitation-token")

        #expect(!accepted)
        #expect(store.acceptance == nil)
        #expect(store.failure != nil)
        #expect(!store.isAccepting)
    }
}
