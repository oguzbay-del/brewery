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
    @ObservationIgnored private var importID: String?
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

    /// Uploads the selected file. The server parses it and gives the new import job.
    func start(file: Data, fileName: String?) async {
        guard phase != .loading, !isApplying else { return }
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.createImport(file: file, fileName: fileName)
            try Task.checkCancellation()
            guard current == generation else { return }
            importID = snapshot.job.id
            show(snapshot)
        } catch {
            guard current == generation else { return }
            record(error)
        }
    }

    /// The device could not read the selected file.
    func fileUnreadable() {
        generation += 1
        phase = .failed(.request(requestID: nil))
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
