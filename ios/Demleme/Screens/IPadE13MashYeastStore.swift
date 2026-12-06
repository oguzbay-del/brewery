import Foundation
import Observation

enum IPadE13MashYeastPhase: Equatable, Sendable {
    case loading
    case loaded(IPadScreenSnapshot)
    case empty
    case error(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE13MashYeastStore {
    private(set) var phase: IPadE13MashYeastPhase = .loading

    @ObservationIgnored private let service: any IPadE13MashYeastService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE13MashYeastService) {
        self.service = service
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.overview()
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = snapshot.isEmpty ? .empty : .loaded(snapshot)
        } catch {
            guard current == generation else { return }
            if error is CancellationError {
                return
            }
            if let serviceError = error as? IPadE13MashYeastServiceError, serviceError == .noWorkspace {
                phase = .error(.noWorkspace)
            } else {
                phase = .error(IPadScreenFailure.from(error))
            }
        }
    }

    func reload() async {
        await load()
    }
}
