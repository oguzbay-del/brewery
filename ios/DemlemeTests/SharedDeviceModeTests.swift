@testable import Demleme
import Foundation
import Testing

@MainActor
struct SharedDeviceModeTests {
    // MARK: - Identity

    @Test func keyIsRandomAndFitsTheRuleOfTheServer() throws {
        let first = try #require(SharedDeviceIdentity.makeKey())
        let second = try #require(SharedDeviceIdentity.makeKey())
        #expect(first != second)
        #expect((32 ... 128).contains(first.count))
        #expect(first.allSatisfy { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "-" || $0 == "_") })
    }

    @Test func identityStoreKeepsAndRemovesTheIdentity() {
        let store = KeychainSharedDeviceIdentityStore(item: InMemorySessionTokenStore())
        #expect(store.identity() == nil)
        #expect(store.save(sharedDeviceIdentity))
        #expect(store.identity() == sharedDeviceIdentity)
        store.clear()
        #expect(store.identity() == nil)
    }

    @Test func descriptionHasNoKey() {
        #expect(!"\(sharedDeviceIdentity)".contains(sharedDeviceIdentity.key))
        #expect(!String(reflecting: sharedDeviceIdentity).contains(sharedDeviceIdentity.key))
    }

    // MARK: - Start and turn on

    @Test func aPersonalDeviceKeepsItsSession() async {
        let bench = SharedDeviceBench(identity: nil, token: "own")
        #expect(!bench.mode.isOn)
        #expect(bench.tokens.token() == "own")
        #expect(!bench.monitor.isSignedOut)
        bench.mode.lock()
        #expect(bench.tokens.token() == "own")
        #expect(await bench.service.calls.isEmpty)
    }

    @Test func aSharedDeviceStartsLocked() async {
        let bench = SharedDeviceBench(token: "left-over")
        #expect(bench.mode.isOn)
        #expect(bench.tokens.token() == nil)
        #expect(bench.monitor.isSignedOut)
        await bench.mode.lockRequest?.value
        #expect(await bench.service.calls == ["lock"])
    }

    @Test func turnOnEndsTheSessionOfTheAdministrator() async {
        let bench = SharedDeviceBench(identity: nil, token: "admin")
        var endedToken: String?
        var wasLockedBefore = false

        let isOn = await bench.mode.turnOn(sharedDeviceIdentity) { token in
            endedToken = token
            // The server call can take long: the screens of the administrator are closed already.
            wasLockedBefore = bench.mode.isOn && bench.monitor.isSignedOut && bench.tokens.token() == nil
        }

        #expect(isOn)
        #expect(endedToken == "admin")
        #expect(wasLockedBefore)
        #expect(bench.tokens.token() == nil)
        #expect(bench.monitor.isSignedOut)
        #expect(bench.identities.identity() == sharedDeviceIdentity)
    }

    @Test func turnOnNeedsAKeychainThatKeepsTheKey() async {
        let bench = SharedDeviceBench(identity: nil, token: "admin", keychain: BrokenIdentityStore())
        var didSignOut = false

        let isOn = await bench.mode.turnOn(sharedDeviceIdentity) { _ in didSignOut = true }

        #expect(!isOn)
        #expect(!didSignOut)
        #expect(!bench.mode.isOn)
        #expect(bench.tokens.token() == "admin")
    }

    // MARK: - Switch

    @Test func switchKeepsTheSessionOfTheMember() async throws {
        let bench = SharedDeviceBench()
        try await bench.signIn()
        #expect(bench.tokens.token() == "member-m1")
        #expect(bench.mode.activeMember == sharedDeviceMembers[0])
        // The lock of the start is done before the switch: a late lock would end the new session.
        #expect(await bench.service.calls == ["lock", "switch m1"])
    }

    @Test func wrongPinOpensNothing() async {
        let bench = SharedDeviceBench()
        await #expect(throws: SharedDeviceProblem.wrongPin) {
            try await bench.mode.switchUser(memberID: "m1", pin: "000000")
        }
        #expect(bench.tokens.token() == nil)
        #expect(bench.mode.activeMember == nil)
        #expect(bench.mode.isOn)
    }

    @Test func switchTakesTheIdleTimeOfTheServer() async throws {
        let bench = SharedDeviceBench(service: FakeSharedDeviceService(idleTimeoutMin: 10))
        try await bench.signIn()
        #expect(bench.mode.identity?.idleTimeoutMin == 10)
        #expect(bench.identities.identity()?.idleTimeoutMin == 10)
    }

    // MARK: - Lock

    @Test func idleTimeLocksTheDevice() async throws {
        let bench = SharedDeviceBench()
        try await bench.signIn()

        bench.wait(minutes: 4)
        bench.mode.userWasActive()
        bench.wait(minutes: 4)
        #expect(!bench.mode.lockIfIdle())
        #expect(bench.tokens.token() == "member-m1")

        bench.wait(minutes: 1)
        // A late touch does not save the session.
        bench.mode.userWasActive()
        #expect(bench.tokens.token() == nil)
        #expect(bench.mode.activeMember == nil)
        #expect(bench.mode.lockedForIdle)
        #expect(bench.monitor.isSignedOut)
        #expect(bench.mode.isOn)
        await bench.mode.lockRequest?.value
        #expect(await bench.service.calls == ["lock", "switch m1", "lock"])
    }

    @Test func returnToTheFrontChecksTheIdleTime() async throws {
        let bench = SharedDeviceBench()
        try await bench.signIn()
        bench.wait(minutes: 30)
        bench.mode.appBecameActive()
        #expect(bench.tokens.token() == nil)
    }

    @Test func returnToTheFrontFindsAnIdentityThatWasNotReadable() {
        let bench = SharedDeviceBench(identity: nil, token: "left-over")
        #expect(bench.identities.save(sharedDeviceIdentity))
        bench.mode.appBecameActive()
        #expect(bench.mode.isOn)
        #expect(bench.tokens.token() == nil)
    }

    @Test func lockByHandIsNotAnIdleLock() async throws {
        let bench = SharedDeviceBench()
        try await bench.signIn()
        bench.mode.lock()
        #expect(bench.tokens.token() == nil)
        #expect(!bench.mode.lockedForIdle)
    }

    // MARK: - Revoked device

    @Test func anInvalidKeyEndsTheMode() async {
        let bench = SharedDeviceBench(service: FakeSharedDeviceService(problem: SharedDeviceProblem.keyInvalid))
        await #expect(throws: SharedDeviceProblem.keyInvalid) {
            _ = try await bench.mode.members()
        }
        #expect(!bench.mode.isOn)
        #expect(bench.identities.identity() == nil)
        #expect(bench.monitor.isSignedOut)
        #expect(bench.monitor.notice == UiText.text("shared_device.removed_notice"))
    }

    @Test func aNetworkErrorKeepsTheMode() async {
        let bench = SharedDeviceBench(service: FakeSharedDeviceService(problem: URLError(.notConnectedToInternet)))
        await #expect(throws: URLError.self) { _ = try await bench.mode.members() }
        #expect(bench.mode.isOn)
        #expect(bench.identities.identity() != nil)
    }
}

private struct BrokenIdentityStore: SharedDeviceIdentityStore {
    func identity() -> SharedDeviceIdentity? { nil }
    func save(_: SharedDeviceIdentity) -> Bool { false }
    func clear() {}
}
