import Foundation
import Observation

/// `home` or `business`, as the server sends it.
typealias WorkspaceMode = WorkspaceCreateInput.Mode

/// The mode of the workspace (E58) and what a change concerns. The server sends every value.
struct WorkspaceModeSnapshot: Sendable, Equatable {
    let mode: WorkspaceMode
    /// Active members other than the caller. They keep their access after a change.
    let otherMembers: Int
    /// Registered shared devices. They work only in Business mode.
    let sharedDevices: Int
    let version: Int64
    /// False: the user sees the mode and cannot change it. The server checks the permission again.
    let canChange: Bool
}

enum ModeSeparationServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// `workspace_mode_get` and `workspace_mode_set`, and the passkey check that the server can ask
/// for before a change (`me_stepup_start`, `me_stepup_finish`).
protocol ModeSeparationService: Sendable {
    func load() async throws -> WorkspaceModeSnapshot
    func change(to mode: WorkspaceMode, version: Int64) async throws -> WorkspaceModeSnapshot
    func startStepUp() async throws -> PasskeyCeremony
    func finishStepUp(challengeID: String, answer: PasskeyAssertionAnswer) async throws
}

/// Why a mode change did not happen.
enum ModeChangeFailure: Sendable, Equatable {
    /// The passkey check was not done: no passkey, or the user closed the sheet.
    case stepUpRequired
    /// Another change came first. The store loaded the new values.
    case stale
    case forbidden
    case other(requestID: String?)
}

/// The passkey check of a mode change did not succeed.
private struct ModeStepUpError: Error {}

@MainActor
@Observable
final class ModeSeparationStore {
    /// Shows the passkey sheet for the second step.
    typealias PasskeyCheck = @MainActor (PasskeyCeremony) async throws -> PasskeyAssertionAnswer

    private(set) var phase: DeliveryScreenState<WorkspaceModeSnapshot>
    private(set) var isSaving = false
    private(set) var failure: ModeChangeFailure?
    /// The mode that the last change set.
    private(set) var changedTo: WorkspaceMode?

    @ObservationIgnored private let service: any ModeSeparationService
    @ObservationIgnored private var generation = 0

    init(
        service: any ModeSeparationService,
        initial: DeliveryScreenState<WorkspaceModeSnapshot> = .loading
    ) {
        self.service = service
        phase = initial
    }

    var snapshot: WorkspaceModeSnapshot? {
        if case let .ready(value) = phase { return value }
        return nil
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let loaded = try await service.load()
            guard current == generation else { return }
            phase = .ready(loaded)
        } catch is CancellationError {
            // The screen closed. The next opening loads again.
        } catch {
            guard current == generation else { return }
            phase = .failed(requestID: APIError.unwrap(error)?.requestId)
        }
    }

    /// Changes the mode. When the server asks for the second step, `passkeyCheck` does it and the
    /// change is tried one more time.
    @discardableResult
    func change(to mode: WorkspaceMode, passkeyCheck: PasskeyCheck? = nil) async -> Bool {
        guard !isSaving, let snapshot, snapshot.canChange, snapshot.mode != mode else { return false }
        isSaving = true
        defer { isSaving = false }
        failure = nil
        changedTo = nil
        do {
            let changed = try await send(mode, version: snapshot.version, passkeyCheck: passkeyCheck)
            phase = .ready(changed)
            changedTo = changed.mode
            return true
        } catch {
            let reason = Self.failure(of: error)
            if reason == .stale { await load() }
            failure = reason
            return false
        }
    }

    private func send(
        _ mode: WorkspaceMode,
        version: Int64,
        passkeyCheck: PasskeyCheck?
    ) async throws -> WorkspaceModeSnapshot {
        do {
            return try await service.change(to: mode, version: version)
        } catch where APIError.unwrap(error)?.code == "step_up_required" {
            guard let passkeyCheck else { throw error }
            do {
                let ceremony = try await service.startStepUp()
                let answer = try await passkeyCheck(ceremony)
                try await service.finishStepUp(challengeID: ceremony.challengeID, answer: answer)
            } catch {
                throw ModeStepUpError()
            }
            return try await service.change(to: mode, version: version)
        }
    }

    private static func failure(of error: any Error) -> ModeChangeFailure {
        if error is ModeStepUpError { return .stepUpRequired }
        guard let apiError = APIError.unwrap(error) else { return .other(requestID: nil) }
        if apiError.code == "step_up_required" { return .stepUpRequired }
        switch apiError.status {
        case 412: return .stale
        case 403: return .forbidden
        default: return .other(requestID: apiError.requestId)
        }
    }
}
