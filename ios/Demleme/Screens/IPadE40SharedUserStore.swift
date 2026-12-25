import Foundation
import Observation

/// E40 (`pane-us`): the user screen of a shared iPad. It has the member tiles and the PIN pad.
@MainActor
@Observable
final class IPadE40SharedUserStore {
    enum Phase: Equatable, Sendable {
        case loading
        case empty
        case ready([SharedDeviceMember])
        /// The workspace has no shared devices now. No PIN opens this iPad.
        case moduleOff
        case failed
    }

    enum Entry: Equatable, Sendable {
        case idle
        case checking
        case wrongPin
        case pinLocked
        case tooManyAttempts
        case failed
    }

    static let pinLength = 6

    private(set) var phase: Phase = .loading
    private(set) var entry: Entry = .idle
    private(set) var selected: SharedDeviceMember?
    /// The typed digits. They leave this store when the request starts, also after an error.
    private(set) var pin = ""

    @ObservationIgnored private let mode: SharedDeviceMode

    init(mode: SharedDeviceMode) {
        self.mode = mode
    }

    var canType: Bool { selected != nil && entry != .checking }
    var isPinComplete: Bool { pin.count == Self.pinLength }

    /// A reload keeps the tiles and the typed digits on the screen.
    func load() async {
        if case .ready = phase {} else { phase = .loading }
        do {
            let members = try await mode.members()
            phase = members.isEmpty ? .empty : .ready(members)
            if let current = selected, !members.contains(current) { clearSelection() }
        } catch is CancellationError {
            return
        } catch SharedDeviceProblem.moduleOff {
            showModuleOff()
        } catch {
            guard !Task.isCancelled else { return }
            phase = .failed
        }
    }

    func select(_ member: SharedDeviceMember) {
        guard entry != .checking else { return }
        selected = member
        pin = ""
        entry = .idle
    }

    func enter(_ digit: Int) {
        guard canType, !isPinComplete, (0 ... 9).contains(digit) else { return }
        pin.append(String(digit))
        entry = .idle
    }

    func deleteDigit() {
        guard canType, !pin.isEmpty else { return }
        pin.removeLast()
    }

    /// Returns `true` when the member is signed in.
    func unlock() async -> Bool {
        guard canType, isPinComplete, let member = selected else { return false }
        let typed = pin
        pin = ""
        entry = .checking
        do {
            try await mode.switchUser(memberID: member.id, pin: typed)
            entry = .idle
            selected = nil
            return true
        } catch SharedDeviceProblem.moduleOff {
            // With an expired subscription the members still load, but no one can switch.
            entry = .idle
            showModuleOff()
        } catch let problem as SharedDeviceProblem {
            entry = switch problem {
            case .wrongPin: .wrongPin
            case .pinLocked: .pinLocked
            case .tooManyAttempts: .tooManyAttempts
            case .keyInvalid, .moduleOff, .unreadableResponse: .failed
            }
        } catch {
            entry = .failed
        }
        return false
    }

    /// Ends shared device mode on this iPad. The sign-in screen opens. The registration of the
    /// device stays on the server; an administrator can remove it.
    func turnOffHere() {
        guard phase == .moduleOff else { return }
        mode.turnOff()
    }

    private func showModuleOff() {
        clearSelection()
        phase = .moduleOff
    }

    private func clearSelection() {
        guard entry != .checking else { return }
        selected = nil
        pin = ""
        entry = .idle
    }
}
