import Foundation
import Observation

@MainActor
@Observable
final class IPadE33RecipeKindStore {
    private(set) var phase: IPadScreenPhase = .idle

    @ObservationIgnored private let service: any IPadE33RecipeKindService
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var overview: IPadScreenSnapshot?

    init(service: any IPadE33RecipeKindService) {
        self.service = service
    }

    func load() async {
        generation += 1
        let current = generation
        overview = nil
        phase = .loading
        do {
            let snapshot = try await service.overview()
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

    func canOpen(record: IPadScreenRecord) -> Bool {
        guard case let .ready(snapshot) = phase else { return false }
        return snapshot.sections.contains(where: { $0.records.contains(record) })
    }

    func open(record: IPadScreenRecord) async {
        guard canOpen(record: record) else { return }
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.detail(recordID: record.id)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = .detail(snapshot, recordID: record.id, title: record.title)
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

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE33RecipeKindServiceError,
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
