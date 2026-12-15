import Foundation
import Observation

enum IPadE14ImportMatchPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case loaded(ImportMatchSnapshot)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE14ImportMatchStore {
    private(set) var phase: IPadE14ImportMatchPhase = .idle
    private(set) var isApplying = false

    @ObservationIgnored private let service: any IPadE14ImportMatchService
    @ObservationIgnored private let importID: String?
    @ObservationIgnored private var generation = 0

    init(service: any IPadE14ImportMatchService, importID: String?) {
        self.service = service
        self.importID = importID
    }

    func load() async {
        guard let importID, !importID.isEmpty else {
            phase = .empty
            return
        }
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.loadImport(id: importID)
            try Task.checkCancellation()
            guard current == generation else { return }
            show(snapshot)
        } catch {
            guard current == generation else { return }
            record(error)
        }
    }

    func reload() async {
        await load()
    }

    func apply() async {
        guard case .loaded = phase, !isApplying, let importID, !importID.isEmpty else {
            return
        }
        generation += 1
        let current = generation
        isApplying = true
        defer { isApplying = false }
        do {
            let snapshot = try await service.applyImport(id: importID)
            try Task.checkCancellation()
            guard current == generation else { return }
            show(snapshot)
        } catch {
            guard current == generation else { return }
            record(error)
        }
    }

    private func show(_ snapshot: ImportMatchSnapshot) {
        phase = snapshot.isEmpty ? .empty : .loaded(snapshot)
    }

    private func record(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        if let serviceError = error as? IPadE14ImportMatchServiceError,
           serviceError == .noWorkspace {
            phase = .failed(.noWorkspace)
            return
        }
        phase = .failed(IPadScreenFailure.from(error))
    }
}
