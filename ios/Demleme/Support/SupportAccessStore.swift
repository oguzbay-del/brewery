import Foundation
import Observation

enum SupportGrantState: Equatable, Sendable {
    case active
    case expired
    case revoked
}

extension SupportGrant {
    /// Display state only. The server stops the access at `endsAt`; it does not trust the device.
    func state(at now: Date) -> SupportGrantState {
        if revokedAt != nil { return .revoked }
        return endsAt > now ? .active : .expired
    }
}

enum SupportGrantFailure: Equatable, Sendable {
    /// The server asks for a new identity check (`403 step_up_required`), and the passkey check
    /// was not done: no passkey, or the user closed the sheet.
    case stepUpRequired
    case other(SupportFailure)

    init(error: any Error) {
        self = error is SupportStepUpError || APIError.unwrap(error)?.code == "step_up_required"
            ? .stepUpRequired
            : .other(SupportFailure(error: error))
    }
}

/// The passkey check of a grant did not succeed.
private struct SupportStepUpError: Error {}

@MainActor
@Observable
final class SupportAccessStore {
    enum Phase: Equatable {
        case idle
        case loading
        case ready(SupportAccessHistory)
        case failed(SupportFailure)
    }

    /// Grant lengths in hours. The server accepts 1 to 72.
    static let hourChoices = [24, 48, 72]
    /// The length of a grant that the user gives together with a new request (`pane-yd`).
    static let requestHours = 72

    /// Shows the passkey sheet for the second step.
    typealias PasskeyCheck = @MainActor (PasskeyCeremony) async throws -> PasskeyAssertionAnswer

    private let service: any SupportAccessService
    private(set) var phase: Phase = .idle
    private(set) var actionFailure: SupportGrantFailure?
    /// The request on whose screen the failed action started.
    private(set) var failureRequestID: UUID?
    private(set) var isSaving = false

    init(service: any SupportAccessService) {
        self.service = service
    }

    /// False until the history is there. A user without the support permission cannot give access.
    var canGrant: Bool {
        if case .ready = phase { return true }
        return false
    }

    /// The grant that is valid at `now` and ends last. A valid grant opens the workspace for the
    /// support team, also when it belongs to another request.
    func activeGrant(at now: Date) -> SupportGrant? {
        guard case let .ready(history) = phase else { return nil }
        return history.grants
            .filter { $0.state(at: now) == .active }
            .max { $0.endsAt < $1.endsAt }
    }

    func load() async {
        phase = .loading
        actionFailure = nil
        await reload()
    }

    /// Gives access. When the server asks for the second step, `passkeyCheck` does it and the
    /// grant is tried one more time.
    @discardableResult
    func grant(hours: Int, requestID: UUID?, passkeyCheck: PasskeyCheck? = nil) async -> Bool {
        await write(requestID: requestID) {
            do {
                try await self.service.createGrant(hours: hours, requestID: requestID)
            } catch where Self.isStepUp(error) {
                guard let passkeyCheck else { throw error }
                do {
                    let ceremony = try await self.service.startStepUp()
                    let answer = try await passkeyCheck(ceremony)
                    try await self.service.finishStepUp(challengeID: ceremony.challengeID, answer: answer)
                } catch {
                    throw SupportStepUpError()
                }
                try await self.service.createGrant(hours: hours, requestID: requestID)
            }
        }
    }

    @discardableResult
    func revoke(id: UUID, requestID: UUID? = nil) async -> Bool {
        await write(requestID: requestID) { try await self.service.revokeGrant(id: id) }
    }

    private func write(requestID: UUID?, _ operation: () async throws -> Void) async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        actionFailure = nil
        failureRequestID = nil
        do {
            try await operation()
        } catch {
            failureRequestID = requestID
            actionFailure = SupportGrantFailure(error: error)
            return false
        }
        await reload()
        return true
    }

    private static func isStepUp(_ error: any Error) -> Bool {
        APIError.unwrap(error)?.code == "step_up_required"
    }

    private func reload() async {
        do {
            phase = .ready(try await service.history())
        } catch {
            phase = .failed(SupportFailure(error: error))
        }
    }
}
