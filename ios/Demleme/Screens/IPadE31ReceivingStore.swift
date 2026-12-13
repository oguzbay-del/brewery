import Foundation
import Observation

enum IPadE31ReceivingPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case ready(IPadScreenSnapshot)
    case detail(IPadScreenSnapshot, lotID: String, title: String)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE31ReceivingStore {
    private(set) var phase: IPadE31ReceivingPhase = .idle
    private(set) var isSubmitting = false

    @ObservationIgnored private let service: any IPadE31ReceivingService
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var overview: IPadScreenSnapshot?

    init(service: any IPadE31ReceivingService) {
        self.service = service
    }

    /// Loads the server totals and the server lots. The store does not add,
    /// subtract or round any quantity.
    func load() async {
        generation += 1
        let current = generation
        overview = nil
        phase = .loading
        do {
            async let totals = service.totals()
            async let lots = service.lots()
            let snapshot = IPadScreenSnapshot(sections: [try await totals, try await lots])
            try Task.checkCancellation()
            guard current == generation else { return }
            overview = snapshot
            phase = snapshot.isEmpty ? .empty : .ready(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load()
    }

    func open(lotID: String, title: String) async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let section = try await service.lot(lotID)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = .detail(
                IPadScreenSnapshot(sections: [section]),
                lotID: lotID,
                title: title
            )
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func closeDetail() {
        guard let overview else { return }
        generation += 1
        phase = overview.isEmpty ? .empty : .ready(overview)
    }

    func receive(_ draft: ReceivingDraft) async {
        await submit { try await self.service.receive(draft) }
    }

    func updateLot(_ draft: LotUpdateDraft) async {
        await submit { try await self.service.updateLot(draft) }
    }

    func move(_ draft: StockMoveDraft) async {
        await submit { try await self.service.move(draft) }
    }

    /// Runs one write operation and then reads the lists again. The new
    /// quantity comes only from the server. If the caller was in a detail
    /// view, the detail is opened again (a failed re-open leaves the failure
    /// phase, which is safe).
    private func submit(_ operation: @escaping @Sendable () async throws -> IPadScreenSection) async {
        let preLotID: String?
        if case let .detail(_, lotID, _) = phase {
            preLotID = lotID
        } else {
            preLotID = nil
        }
        generation += 1
        let current = generation
        isSubmitting = true
        do {
            _ = try await operation()
        } catch {
            guard current == generation else { return }
            isSubmitting = false
            apply(error)
            return
        }
        isSubmitting = false
        await load()
        if let preLotID {
            await open(lotID: preLotID, title: "")
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE31ReceivingServiceError,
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
