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

/// The answer of the user when a movement equals one that got no clear answer.
enum IPadE39VesselRepeat: Sendable {
    /// The same movement again, with the same time: the server records it one time only.
    case retry
    /// A separate movement, with a new time.
    case newMovement
}

@MainActor
@Observable
final class IPadE39VesselMoveStore {
    private(set) var phase: IPadE39VesselMovePhase = .idle
    /// The last refused or unanswered movement. The form stays open.
    private(set) var notice: TankWriteFailure?
    private(set) var canRecord = true
    /// A movement that waits for `IPadE39VesselRepeat`. Nothing is sent before the answer.
    private(set) var repeatQuestion: IPadE39VesselMoveRequest?

    @ObservationIgnored private let service: any IPadE39VesselMoveService
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private let now: () -> Date
    /// The times of the movements without a clear answer. A retry sends the same time, also when
    /// the user tried a different movement in between.
    @ObservationIgnored private var unanswered: [IPadE39VesselMoveRequest: Date] = [:]

    init(service: any IPadE39VesselMoveService, now: @escaping () -> Date = { Date() }) {
        self.service = service
        self.now = now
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
        notice = nil
        repeatQuestion = nil
        do {
            canRecord = await service.canRecord()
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

    func transfer(
        from fromID: String,
        to toID: String,
        amountL: Double,
        lossL: Double? = nil,
        kind: IPadE39VesselMoveKind = .transfer,
        repeating: IPadE39VesselRepeat? = nil
    ) async {
        guard canRecord, fromID != toID, amountL > 0 else { return }
        if let lossL, !(0 ... amountL).contains(lossL) { return }
        guard case let .ready(currentSnapshot) = phase else { return }

        let request = IPadE39VesselMoveRequest(
            fromVesselID: fromID, toVesselID: toID, amountL: amountL, kind: kind, lossL: lossL
        )
        // The tank list cannot show that an earlier movement is recorded: only the user knows.
        repeatQuestion = unanswered[request] != nil && repeating == nil ? request : nil
        guard repeatQuestion == nil else { return }
        if repeating == .newMovement { unanswered[request] = nil }

        generation += 1
        let current = generation
        phase = .submitting(currentSnapshot)
        notice = nil

        let occurredAt = unanswered[request] ?? now()
        unanswered[request] = occurredAt

        do {
            let updated = try await service.transfer(request, occurredAt: occurredAt)
            unanswered[request] = nil
            guard current == generation else { return }
            phase = .success(updated.vessels.isEmpty ? currentSnapshot : updated)
        } catch let failure as TankWriteFailure {
            if failure.isFinal { unanswered[request] = nil }
            guard current == generation else { return }
            await show(failure, over: currentSnapshot, generation: current)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    /// The user closed the question. The kept time stays.
    func cancelRepeat() {
        repeatQuestion = nil
    }

    func dismissSuccess() {
        guard case let .success(snapshot) = phase else { return }
        phase = .ready(snapshot)
    }

    /// Keeps the form with a message. After a `409` the tank list can be old.
    private func show(
        _ failure: TankWriteFailure,
        over snapshot: IPadE39VesselMoveSnapshot,
        generation current: Int
    ) async {
        if failure.status == 401 {
            phase = .permission(.signInRequired)
            return
        }
        notice = failure
        phase = .ready(snapshot)
        guard failure.status == 409, let fresh = try? await service.load() else { return }
        guard current == generation, !fresh.vessels.isEmpty else { return }
        phase = .ready(fresh)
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
