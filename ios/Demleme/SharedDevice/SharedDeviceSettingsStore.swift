import Foundation
import Observation

/// Settings › Shared device on the iPad (E40): the caller's PIN, turning on the mode on this
/// iPad, and the shared devices of the workspace.
@MainActor
@Observable
final class SharedDeviceSettingsStore {
    enum Phase: Equatable {
        case loading
        case ready
        case failed
    }

    enum PinState: Equatable {
        case idle
        case saving
        case saved
        case invalid
        case failed
    }

    enum Problem: Equatable {
        case passkeyNeeded
        /// The Keychain did not keep the key. The mode is not on.
        case keyNotSaved
        case actionFailed
    }

    /// The idle times of the picker. The server accepts 1 to 60 minutes.
    static let idleChoices = [1, 2, 5, 10, 15, 30, 60]

    var deviceName: String
    var idleTimeoutMin = 5
    private(set) var phase: Phase = .loading
    private(set) var canManage = false
    private(set) var devices: [SharedDeviceRecord] = []
    private(set) var pinState: PinState = .idle
    private(set) var problem: Problem?
    private(set) var isRevoking = false
    /// Holds the passkeys and does the second step.
    let access: AccountAccessStore
    let mode: SharedDeviceMode

    @ObservationIgnored private let service: any SharedDeviceAdminService
    @ObservationIgnored private let makeKey: () -> String?
    /// Kept while the server may have the device already, so a new try is the same request.
    @ObservationIgnored private var pendingDraft: SharedDeviceDraft?

    init(
        mode: SharedDeviceMode,
        service: any SharedDeviceAdminService,
        access: AccountAccessStore,
        deviceName: String,
        makeKey: @escaping () -> String? = SharedDeviceIdentity.makeKey
    ) {
        self.mode = mode
        self.service = service
        self.access = access
        self.deviceName = deviceName
        self.makeKey = makeKey
    }

    var isBusy: Bool { access.isSaving || isRevoking || pinState == .saving }

    private var trimmedName: String { deviceName.trimmingCharacters(in: .whitespacesAndNewlines) }

    /// The administrator saves a PIN first. Without it, no one who can turn off the mode could
    /// open the device again.
    var canTurnOn: Bool {
        !isBusy && !mode.isOn && canManage && pinState == .saved
            && !trimmedName.isEmpty && trimmedName.count <= 100
    }

    func load() async {
        phase = .loading
        problem = nil
        do {
            canManage = try await service.canManage()
            devices = canManage ? try await service.devices() : []
            // A member session on a shared device cannot use a passkey.
            if canManage, !mode.isOn {
                await access.loadMethods()
                guard access.failure == nil else {
                    phase = .failed
                    return
                }
            }
            phase = .ready
        } catch {
            phase = .failed
        }
    }

    /// Returns `true` when the typed PIN must leave the field.
    func savePin(_ pin: String) async -> Bool {
        guard !isBusy else { return false }
        guard InvitationStore.isValidPin(pin) else {
            pinState = .invalid
            return false
        }
        pinState = .saving
        do {
            try await service.setPin(pin)
            pinState = .saved
            return true
        } catch {
            pinState = .failed
            return false
        }
    }

    /// Registers this iPad and ends the session of the administrator. The user screen opens after
    /// a success.
    func turnOn(ceremonies: any SignInCeremonies) async -> Bool {
        guard canTurnOn else { return false }
        problem = nil
        guard let draft = nextDraft() else {
            problem = .actionFailed
            return false
        }
        var created: SharedDeviceIdentity?
        let ok = await access.protected(ceremonies) {
            // The second step refuses the first try; the request after it can lose its answer.
            self.pendingDraft = draft
            do {
                created = try await self.service.create(draft)
            } catch is SharedDevicePasskeyNeeded {
                self.problem = .passkeyNeeded
            } catch {
                // The server did not make the device, so the next try can be a new request.
                if APIError.isFinalRefusal(error) { self.pendingDraft = nil }
                throw error
            }
        }
        guard ok, let identity = created else { return false }
        pendingDraft = nil
        let service = service
        guard await mode.turnOn(identity, endSession: { try? await service.endSession(token: $0) }) else {
            // Nobody has the key, so the new device is of no use.
            try? await service.revoke(id: identity.deviceID)
            problem = .keyNotSaved
            return false
        }
        return true
    }

    /// Revokes a device: its key stops and its open session ends.
    func revoke(_ device: SharedDeviceRecord) async {
        guard !isBusy else { return }
        isRevoking = true
        defer { isRevoking = false }
        problem = nil
        do {
            try await service.revoke(id: device.id)
        } catch where APIError.unwrap(error)?.status == 404 {
            // Another administrator revoked it first.
        } catch {
            problem = .actionFailed
            return
        }
        if device.id == mode.identity?.deviceID {
            mode.turnOff()
        } else {
            devices = (try? await service.devices()) ?? devices.filter { $0.id != device.id }
        }
    }

    private func nextDraft() -> SharedDeviceDraft? {
        if let pendingDraft, pendingDraft.name == trimmedName, pendingDraft.idleTimeoutMin == idleTimeoutMin {
            return pendingDraft
        }
        guard let key = makeKey() else { return nil }
        let draft = SharedDeviceDraft(
            name: trimmedName,
            idleTimeoutMin: idleTimeoutMin,
            key: key,
            idempotencyKey: UUID().uuidString.lowercased()
        )
        pendingDraft = draft
        return draft
    }
}
