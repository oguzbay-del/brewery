@testable import Demleme
import Foundation

let sharedDeviceIdentity = SharedDeviceIdentity(
    deviceID: "0192f1c0-7a3b-7000-8000-00000000002a",
    workspaceID: "0192f1c0-7a3b-7000-8000-00000000000c",
    key: "device-key-device-key-device-key-1",
    name: "Brewhouse iPad",
    idleTimeoutMin: 5
)

let sharedDeviceMembers = [
    SharedDeviceMember(id: "m1", displayName: "Mert Demir"),
    SharedDeviceMember(id: "m2", displayName: "Elif")
]

/// The device endpoints. The right PIN is `123456`.
actor FakeSharedDeviceService: SharedDeviceService {
    private(set) var calls: [String] = []
    private var problem: (any Error)?
    private let tiles: [SharedDeviceMember]
    private let idleTimeoutMin: Int

    init(
        members: [SharedDeviceMember] = sharedDeviceMembers,
        problem: (any Error)? = nil,
        idleTimeoutMin: Int = 5
    ) {
        tiles = members
        self.problem = problem
        self.idleTimeoutMin = idleTimeoutMin
    }

    func fail(with problem: (any Error)?) {
        self.problem = problem
    }

    func members(of _: SharedDeviceIdentity) async throws -> [SharedDeviceMember] {
        calls.append("members")
        if let problem { throw problem }
        return tiles
    }

    func switchUser(
        on _: SharedDeviceIdentity,
        memberID: String,
        pin: String
    ) async throws -> SharedDeviceSession {
        calls.append("switch \(memberID)")
        if let problem { throw problem }
        guard pin == "123456", let member = tiles.first(where: { $0.id == memberID }) else {
            throw SharedDeviceProblem.wrongPin
        }
        return SharedDeviceSession(token: "member-\(memberID)", member: member, idleTimeoutMin: idleTimeoutMin)
    }

    func lock(_: SharedDeviceIdentity) async throws {
        calls.append("lock")
    }
}

struct InMemorySignedInUser: SignedInUserStore {
    func userID() -> String? { nil }
    func save(_: String?) {}
}

@MainActor
final class TestClock {
    var time = ContinuousClock.now
}

/// One shared iPad with its fakes and a clock that the test moves.
@MainActor
final class SharedDeviceBench {
    let item = InMemorySessionTokenStore()
    let tokens: InMemorySessionTokenStore
    let monitor = SessionMonitor()
    let service: FakeSharedDeviceService
    let clock = TestClock()
    private(set) var mode: SharedDeviceMode!

    var identities: KeychainSharedDeviceIdentityStore { KeychainSharedDeviceIdentityStore(item: item) }

    init(
        identity: SharedDeviceIdentity? = sharedDeviceIdentity,
        token: String? = nil,
        service: FakeSharedDeviceService = FakeSharedDeviceService(),
        keychain: (any SharedDeviceIdentityStore)? = nil
    ) {
        tokens = InMemorySessionTokenStore(token: token)
        self.service = service
        if let identity { _ = identities.save(identity) }
        mode = SharedDeviceMode(
            identities: keychain ?? identities,
            service: service,
            tokens: tokens,
            users: InMemorySignedInUser(),
            monitor: monitor,
            now: { [clock] in clock.time }
        )
    }

    func wait(minutes: Int) {
        clock.time = clock.time.advanced(by: .seconds(minutes * 60))
    }

    /// Opens the device as the first member, as the app shell does.
    func signIn() async throws {
        try await mode.switchUser(memberID: "m1", pin: "123456")
        monitor.sessionStarted()
    }
}
