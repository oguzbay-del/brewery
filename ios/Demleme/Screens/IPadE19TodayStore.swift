import Foundation
import Observation

enum IPadE19TodayPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case loaded(IPadScreenSnapshot)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE19TodayStore {
    private(set) var phase: IPadE19TodayPhase = .idle

    @ObservationIgnored private let service: any IPadE19TodayService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE19TodayService) {
        self.service = service
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.today()
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = Self.isEmpty(snapshot) ? .empty : .loaded(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load()
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE19TodayServiceError,
           serviceError == .noWorkspace {
            failure = .noWorkspace
        } else {
            failure = IPadScreenFailure.from(error)
        }
        phase = .failed(failure)
    }

    private static func isEmpty(_ snapshot: IPadScreenSnapshot) -> Bool {
        snapshot.sections.allSatisfy { $0.records.isEmpty }
    }
}
