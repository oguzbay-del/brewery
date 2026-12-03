import Foundation
import Observation

enum IPadScreenPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case ready(IPadScreenSnapshot)
    case detail(IPadScreenSnapshot, recordID: String, title: String)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE01E10Store {
    private(set) var screen: IPadScreenKey = .e01
    private(set) var phase: IPadScreenPhase = .idle

    @ObservationIgnored private let service: any IPadE01E10Service
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var overview: IPadScreenSnapshot?

    init(service: any IPadE01E10Service) {
        self.service = service
    }

    func load(_ nextScreen: IPadScreenKey) async {
        generation += 1
        let current = generation
        screen = nextScreen
        overview = nil
        phase = .loading
        do {
            let snapshot = try await service.overview(nextScreen)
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
        await load(screen)
    }

    func canOpen(record: IPadScreenRecord) -> Bool {
        guard case let .ready(snapshot) = phase else { return false }
        return screen.hasDetail(for: record.id)
            && snapshot.sections.contains(where: { $0.records.contains(record) })
    }

    func open(record: IPadScreenRecord) async {
        guard canOpen(record: record) else { return }
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.detail(screen, recordID: record.id)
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
        if let serviceError = error as? IPadE01E10ServiceError,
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
