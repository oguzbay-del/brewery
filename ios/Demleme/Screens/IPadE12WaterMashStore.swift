import Foundation
import Observation

enum IPadE12WaterMashPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case loaded(IPadE12WaterMashSnapshot)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE12WaterMashStore {
    private(set) var phase: IPadE12WaterMashPhase = .idle

    @ObservationIgnored private let service: any IPadE12WaterMashService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE12WaterMashService) {
        self.service = service
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            async let waterTask = service.waterProfiles()
            async let mashTask = service.mashProfiles()
            let (waterProfiles, mashProfiles) = try await (waterTask, mashTask)
            try Task.checkCancellation()
            guard current == generation else { return }
            let snapshot = IPadE12WaterMashSnapshot(
                waterProfiles: waterProfiles,
                mashProfiles: mashProfiles
            )
            phase = snapshot.isEmpty ? .empty : .loaded(snapshot)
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
        if let serviceError = error as? IPadE12WaterMashServiceError,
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
