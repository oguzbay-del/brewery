import Foundation
import Observation

/// Shared device mode of this iPad (E40, ADR-0009 rule 7).
///
/// While the mode is on, the only sessions on the device are the short ones that a member opens
/// with a PIN. The mode removes every other token: the one of the administrator who turned it
/// on, and the one that a closed app left. The server checks the PIN, the key and the
/// permissions; this type only keeps the identity and locks the screen.
@MainActor
@Observable
final class SharedDeviceMode {
    private(set) var identity: SharedDeviceIdentity?
    /// The member who opened the device. `nil` while the device is locked.
    private(set) var activeMember: SharedDeviceMember?
    /// True when the last lock came from the idle time.
    private(set) var lockedForIdle = false
    /// The last lock request. A new switch waits for it: a late lock would close the new session.
    @ObservationIgnored private(set) var lockRequest: Task<Void, Never>?

    @ObservationIgnored private let identities: any SharedDeviceIdentityStore
    @ObservationIgnored private let service: any SharedDeviceService
    @ObservationIgnored private let tokens: any SessionTokenStore
    @ObservationIgnored private let users: any SignedInUserStore
    @ObservationIgnored private let monitor: SessionMonitor
    @ObservationIgnored private let now: @MainActor () -> ContinuousClock.Instant
    @ObservationIgnored private var lastActivity: ContinuousClock.Instant
    @ObservationIgnored private var idleWatch: Task<Void, Never>?

    /// Make it before the first request of the app. A device in shared mode starts locked.
    init(
        identities: any SharedDeviceIdentityStore,
        service: any SharedDeviceService,
        tokens: any SessionTokenStore = KeychainSessionTokenStore.shared,
        users: any SignedInUserStore = DeviceSignedInUser(),
        monitor: SessionMonitor? = nil,
        now: @escaping @MainActor () -> ContinuousClock.Instant = { ContinuousClock.now }
    ) {
        self.identities = identities
        self.service = service
        self.tokens = tokens
        self.users = users
        self.monitor = monitor ?? .shared
        self.now = now
        lastActivity = now()
        identity = identities.identity()
        lock()
    }

    static func live(api: APIClient) -> SharedDeviceMode {
        SharedDeviceMode(
            identities: KeychainSharedDeviceIdentityStore.shared,
            service: LiveSharedDeviceService(api: api)
        )
    }

    var isOn: Bool { identity != nil }

    // MARK: - Turn on and off

    /// Keeps the identity of the new shared device and locks the screen, then ends the session of
    /// the administrator. The lock comes first: the server call can take long, and the screens of
    /// the administrator must not stay open for that time. `endSession` gets the token that the
    /// lock removed. Returns `false` when the Keychain did not keep the identity; nothing changed
    /// then.
    func turnOn(
        _ identity: SharedDeviceIdentity,
        endSession: (_ token: String) async -> Void
    ) async -> Bool {
        guard identities.save(identity) else {
            identities.clear()
            return false
        }
        let administratorToken = tokens.token()
        self.identity = identity
        lock()
        if let administratorToken { await endSession(administratorToken) }
        return true
    }

    /// Ends the mode on this iPad: the device is revoked, its key was changed on the server, or
    /// the plan of the workspace has no shared devices now. The next person signs in as on a
    /// personal device. This opens nothing: a locked device has no session token.
    func turnOff() {
        guard isOn else { return }
        identities.clear()
        identity = nil
        endUse()
        tokens.clear()
        users.save(nil)
        monitor.sessionEnded(notice: UiText.text("shared_device.removed_notice"))
    }

    // MARK: - Members

    /// The members who can open the device.
    func members() async throws -> [SharedDeviceMember] {
        try await withIdentity { try await self.service.members(of: $0) }
    }

    /// Sends the PIN to the server and keeps the new user session. The device does not check the
    /// PIN and does not keep it.
    func switchUser(memberID: String, pin: String) async throws {
        await lockRequest?.value
        try await withIdentity { identity in
            let opened = try await self.service.switchUser(on: identity, memberID: memberID, pin: pin)
            // The mode ended while the server worked.
            guard self.identity?.deviceID == identity.deviceID else { throw CancellationError() }
            self.tokens.save(opened.token)
            self.begin(opened)
        }
    }

    /// Runs a call with the device key. An invalid key ends the mode.
    private func withIdentity<Value: Sendable>(
        _ operation: (SharedDeviceIdentity) async throws -> Value
    ) async throws -> Value {
        guard let identity else { throw SharedDeviceProblem.keyInvalid }
        do {
            return try await operation(identity)
        } catch SharedDeviceProblem.keyInvalid {
            if self.identity == identity { turnOff() }
            throw SharedDeviceProblem.keyInvalid
        }
    }

    // MARK: - Lock

    /// Ends the session of the member and opens the user screen. The token goes away at once;
    /// the server call can come later.
    func lock() {
        guard let identity else { return }
        endUse()
        lockedForIdle = false
        tokens.clear()
        users.save(nil)
        monitor.sessionEnded()
        let previous = lockRequest
        let service = service
        lockRequest = Task {
            await previous?.value
            try? await service.lock(identity)
        }
    }

    /// The person touched the screen or typed.
    func userWasActive() {
        // A touch after the idle time does not make the session longer.
        guard !lockIfIdle() else { return }
        lastActivity = now()
    }

    /// Locks when the idle time is over. Returns `true` when it locked.
    @discardableResult
    func lockIfIdle() -> Bool {
        guard let identity, activeMember != nil,
              lastActivity.duration(to: now()) >= .seconds(identity.idleTimeoutMin * 60),
              // The session can be closed already, for example after a 401.
              tokens.token() != nil
        else { return false }
        lock()
        lockedForIdle = true
        return true
    }

    /// The app came to the front.
    func appBecameActive() {
        // The system can start the app before the first unlock of the iPad. The Keychain gives
        // nothing then, so read it again.
        if identity == nil, let saved = identities.identity() {
            identity = saved
            lock()
        }
        lockIfIdle()
    }

    private func begin(_ opened: SharedDeviceSession) {
        activeMember = opened.member
        lockedForIdle = false
        lastActivity = now()
        if var changed = identity, changed.idleTimeoutMin != opened.idleTimeoutMin {
            changed.idleTimeoutMin = opened.idleTimeoutMin
            _ = identities.save(changed)
            identity = changed
        }
        idleWatch?.cancel()
        idleWatch = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                guard !Task.isCancelled, let self else { return }
                self.lockIfIdle()
            }
        }
    }

    private func endUse() {
        idleWatch?.cancel()
        idleWatch = nil
        activeMember = nil
    }
}
