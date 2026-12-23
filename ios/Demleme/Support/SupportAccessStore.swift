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
    /// The server asks for a new identity check (`403 step_up_required`).
    case stepUpRequired
    case other(SupportFailure)

    init(error: any Error) {
        self = APIError.unwrap(error)?.code == "step_up_required"
            ? .stepUpRequired
            : .other(SupportFailure(error: error))
    }
}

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

    private let service: any SupportAccessService
    private(set) var phase: Phase = .idle
    private(set) var actionFailure: SupportGrantFailure?
    private(set) var isSaving = false

    init(service: any SupportAccessService) {
        self.service = service
    }

    func load() async {
        phase = .loading
        actionFailure = nil
        await reload()
    }

    func grant(hours: Int, requestID: UUID?) async {
        await write { try await $0.createGrant(hours: hours, requestID: requestID) }
    }

    func revoke(id: UUID) async {
        await write { try await $0.revokeGrant(id: id) }
    }

    private func write(_ operation: @Sendable (any SupportAccessService) async throws -> Void) async {
        guard !isSaving else { return }
        isSaving = true
        actionFailure = nil
        do {
            try await operation(service)
            await reload()
        } catch {
            actionFailure = SupportGrantFailure(error: error)
        }
        isSaving = false
    }

    private func reload() async {
        do {
            phase = .ready(try await service.history())
        } catch {
            phase = .failed(SupportFailure(error: error))
        }
    }
}
