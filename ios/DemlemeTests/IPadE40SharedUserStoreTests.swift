@testable import Demleme
import XCTest

@MainActor
final class IPadE40SharedUserStoreTests: XCTestCase {
    func testLoadShowsMembers() async {
        let member = IPadE40SharedUser(id: "u1", displayName: "Ada", detail: "Brewer")
        let service = StubSharedUserService(members: [member])
        let store = IPadE40SharedUserStore(service: service)

        await store.load()

        XCTAssertEqual(store.members, [member])
        XCTAssertEqual(store.phase, .ready([member]))
    }

    func testLoadEmptyShowsEmpty() async {
        let service = StubSharedUserService(members: [])
        let store = IPadE40SharedUserStore(service: service)

        await store.load()

        XCTAssertEqual(store.phase, .empty)
    }

    func testSwitchUserSucceeds() async {
        let member = IPadE40SharedUser(id: "u1", displayName: "Ada", detail: nil)
        let service = StubSharedUserService(members: [member])
        let store = IPadE40SharedUserStore(service: service)
        await store.load()

        await store.switchUser(to: member, pin: "1234")

        XCTAssertEqual(store.phase, .switched(member))
        XCTAssertEqual(service.lastMemberID, "u1")
        XCTAssertEqual(service.lastPin, "1234")
    }

    func testSwitchUserInvalidPin() async {
        let member = IPadE40SharedUser(id: "u1", displayName: "Ada", detail: nil)
        let service = StubSharedUserService(
            members: [member],
            switchError: .invalidPin
        )
        let store = IPadE40SharedUserStore(service: service)
        await store.load()

        await store.switchUser(to: member, pin: "0000")

        XCTAssertEqual(store.phase, .invalidPin)
    }
}

private final class StubSharedUserService: IPadE40SharedUserService, @unchecked Sendable {
    private let stubMembers: [IPadE40SharedUser]
    private let switchError: IPadE40SharedUserServiceError?
    private(set) var lastMemberID: String?
    private(set) var lastPin: String?

    init(
        members: [IPadE40SharedUser],
        switchError: IPadE40SharedUserServiceError? = nil
    ) {
        self.stubMembers = members
        self.switchError = switchError
    }

    func members() async throws -> [IPadE40SharedUser] {
        stubMembers
    }

    func switchUser(memberID: String, pin: String) async throws {
        lastMemberID = memberID
        lastPin = pin
        if let switchError {
            throw switchError
        }
    }
}
