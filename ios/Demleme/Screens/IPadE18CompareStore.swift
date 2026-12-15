import Foundation
import Observation

enum IPadComparePhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case loaded(IPadCompareSnapshot)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE18CompareStore {
    private(set) var phase: IPadComparePhase = .idle
    private(set) var fromVersionID: String = ""
    private(set) var toVersionID: String = ""

    @ObservationIgnored private let service: any IPadE18CompareService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE18CompareService) {
        self.service = service
    }

    func load(fromVersionID: String, toVersionID: String) async {
        generation += 1
        let current = generation
        self.fromVersionID = fromVersionID
        self.toVersionID = toVersionID
        phase = .loading
        do {
            let snapshot = try await service.compare(
                fromVersionID: fromVersionID,
                toVersionID: toVersionID
            )
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = snapshot.isEmpty ? .empty : .loaded(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load(fromVersionID: fromVersionID, toVersionID: toVersionID)
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE18CompareServiceError,
           serviceError == .noWorkspace {
            failure = .noWorkspace
        } else {
            failure = IPadScreenFailure.from(error)
        }
        phase = .failed(failure)
    }
}
