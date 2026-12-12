@testable import Demleme
import XCTest

@MainActor
final class IPadE41InvitationStoreTests: XCTestCase {
    func testLoadShowsRolesAndInvitations() async {
        let brewer = IPadE41Role(id: "role-brewer", name: "Brewer")
        let pending = IPadE41Invitation(
            id: "invitation-1",
            roleID: "role-brewer",
            roleName: "Brewer",
            expiresAt: "2026-11-21T10:00:00Z"
        )
        let service = StubInvitationService(
            snapshot: IPadE41InvitationSnapshot(roles: [brewer], invitations: [pending])
        )
        let store = IPadE41InvitationStore(service: service)

        await store.load()

        guard case let .ready(loaded) = store.phase else {
            return XCTFail("expected ready phase, got \(store.phase)")
        }
        XCTAssertEqual(loaded.roles.map { $0.id }, ["role-brewer"])
        XCTAssertEqual(loaded.invitations.map { $0.id }, ["invitation-1"])
        XCTAssertEqual(loaded.invitations.first?.roleName, "Brewer")
    }

    func testLoadShowsEmptyState() async {
        let service = StubInvitationService(
            snapshot: IPadE41InvitationSnapshot(roles: [], invitations: [])
        )
        let store = IPadE41InvitationStore(service: service)

        await store.load()

        XCTAssertEqual(store.phase, .empty)
        XCTAssertTrue(store.invitations.isEmpty)
    }

    func testSendCreatesInvitation() async {
        let brewer = IPadE41Role(id: "role-brewer", name: "Brewer")
        let created = IPadE41CreatedInvitation(
            invitation: IPadE41Invitation(
                id: "invitation-2",
                roleID: "role-brewer",
                roleName: "Brewer",
                expiresAt: "2026-11-28T10:00:00Z"
            ),
            emailSent: true
        )
        let service = StubInvitationService(
            snapshot: IPadE41InvitationSnapshot(roles: [brewer], invitations: []),
            createResult: created
        )
        let store = IPadE41InvitationStore(service: service)
        await store.load()

        let sent = await store.send(email: "sam@example.com", roleID: "role-brewer")

        XCTAssertTrue(sent)
        XCTAssertEqual(store.notice, .sent(emailSent: true))
        XCTAssertEqual(store.invitations.map { $0.id }, ["invitation-2"])
        let requests = await service.requests
        XCTAssertEqual(requests.map { $0.email }, ["sam@example.com"])
        XCTAssertEqual(requests.map { $0.roleID }, ["role-brewer"])
    }

    func testRevokeRemovesInvitation() async {
        let brewer = IPadE41Role(id: "role-brewer", name: "Brewer")
        let pending = IPadE41Invitation(
            id: "invitation-1",
            roleID: "role-brewer",
            roleName: "Brewer",
            expiresAt: "2026-11-21T10:00:00Z"
        )
        let service = StubInvitationService(
            snapshot: IPadE41InvitationSnapshot(roles: [brewer], invitations: [pending])
        )
        let store = IPadE41InvitationStore(service: service)
        await store.load()
        guard let target = store.invitations.first else {
            return XCTFail("expected an invitation")
        }

        await store.revoke(target)

        XCTAssertEqual(store.notice, .revoked)
        XCTAssertTrue(store.invitations.isEmpty)
        let revoked = await service.revokedIDs
        XCTAssertEqual(revoked, ["invitation-1"])
    }

    func testSendMapsForbiddenToPermission() async {
        let brewer = IPadE41Role(id: "role-brewer", name: "Brewer")
        let service = StubInvitationService(
            snapshot: IPadE41InvitationSnapshot(roles: [brewer], invitations: []),
            createError: APIError.unexpected(status: 403)
        )
        let store = IPadE41InvitationStore(service: service)
        await store.load()

        let sent = await store.send(email: "sam@example.com", roleID: "role-brewer")

        XCTAssertFalse(sent)
        XCTAssertEqual(store.phase, .permission(.forbidden))
        XCTAssertNil(store.notice)
    }

    func testLoadMapsNoWorkspaceToPermission() async {
        let service = StubInvitationService(
            overviewError: IPadE41InvitationServiceError.noWorkspace
        )
        let store = IPadE41InvitationStore(service: service)

        await store.load()

        XCTAssertEqual(store.phase, .permission(.noWorkspace))
    }
}

private actor StubInvitationService: IPadE41InvitationService {
    private var snapshot: IPadE41InvitationSnapshot
    private let createResult: IPadE41CreatedInvitation?
    private let overviewError: (any Error)?
    private let createError: (any Error)?
    private let revokeError: (any Error)?
    private(set) var requests: [(email: String, roleID: String)] = []
    private(set) var revokedIDs: [String] = []

    init(
        snapshot: IPadE41InvitationSnapshot = IPadE41InvitationSnapshot(
            roles: [],
            invitations: []
        ),
        createResult: IPadE41CreatedInvitation? = nil,
        overviewError: (any Error)? = nil,
        createError: (any Error)? = nil,
        revokeError: (any Error)? = nil
    ) {
        self.snapshot = snapshot
        self.createResult = createResult
        self.overviewError = overviewError
        self.createError = createError
        self.revokeError = revokeError
    }

    func overview() async throws -> IPadE41InvitationSnapshot {
        if let overviewError {
            throw overviewError
        }
        return snapshot
    }

    func create(email: String, roleID: String) async throws -> IPadE41CreatedInvitation {
        requests.append((email: email, roleID: roleID))
        if let createError {
            throw createError
        }
        guard let createResult else {
            throw IPadE41InvitationServiceError.unreadableResponse
        }
        snapshot = IPadE41InvitationSnapshot(
            roles: snapshot.roles,
            invitations: snapshot.invitations + [createResult.invitation]
        )
        return createResult
    }

    func revoke(id: String) async throws {
        revokedIDs.append(id)
        if let revokeError {
            throw revokeError
        }
        snapshot = IPadE41InvitationSnapshot(
            roles: snapshot.roles,
            invitations: snapshot.invitations.filter { $0.id != id }
        )
    }
}
