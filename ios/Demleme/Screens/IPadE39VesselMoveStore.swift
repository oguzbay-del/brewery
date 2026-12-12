import Foundation
import Observation

enum IPadE39VesselMovePhase: Equatable, Sendable {
    case idle
    case loading
    case ready(IPadE39VesselMoveSnapshot)
    case submitting(IPadE39VesselMoveSnapshot)
    case success(IPadE39VesselMoveSnapshot)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE39VesselMoveStore {
    private(set) var phase: IPadE39VesselMovePhase = .idle

    @ObservationIgnored private let service: any IPadE39VesselMoveService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE39VesselMoveService) {
        self.service = service
    }

    var vessels: [IPadE39VesselOccupancy] {
        switch phase {
        case let .ready(snapshot), let .submitting(snapshot), let .success(snapshot):
            snapshot.vessels
        case .idle, .loading, .permission, .failed:
            []
        }
    }

    var snapshot: IPadE39VesselMoveSnapshot? {
        switch phase {
        case let .ready(snapshot), let .submitting(snapshot), let .success(snapshot):
            snapshot
        case .idle, .loading, .permission, .failed:
            nil
        }
    }

    var isSubmitting: Bool {
        if case .submitting = phase {
            return true
        }
        return false
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.load()
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = .ready(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load()
    }

    func transfer(from fromID: String, to toID: String, amountL: Double) async {
        guard fromID != toID, amountL > 0 else { return }
        guard case let .ready(currentSnapshot) = phase else { return }

        generation += 1
        let current = generation
        phase = .submitting(currentSnapshot)

        do {
            let updated = try await service.transfer(
                IPadE39VesselMoveRequest(
                    fromVesselID: fromID,
                    toVesselID: toID,
                    amountL: amountL
                )
            )
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = .success(updated)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func dismissSuccess() {
        guard case let .success(snapshot) = phase else { return }
        phase = .ready(snapshot)
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }

        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE39VesselMoveServiceError,
           serviceError == .noWorkspace {
            failure = .noWorkspace
        } else {
            failure = IPadScreenFailure.from(error)
        }

        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            phase = .permission(failure)
        case .unavailable, .request:
            phase = .failed(failure)
        }
    }
}
