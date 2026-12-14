import Foundation
import Observation

enum IPadSearchPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case ready(IPadSearchSnapshot)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE36SearchStore {
    private(set) var query: String = ""
    private(set) var phase: IPadSearchPhase = .idle

    @ObservationIgnored private let service: any IPadE36SearchService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE36SearchService) {
        self.service = service
    }

    func search(_ rawQuery: String) async {
        let trimmed = rawQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        generation += 1
        let current = generation
        query = trimmed
        guard !trimmed.isEmpty else {
            phase = .idle
            return
        }
        phase = .loading
        do {
            let snapshot = try await service.search(trimmed)
            try Task.checkCancellation()
            guard current == generation else { return }
            if !snapshot.query.isEmpty {
                query = snapshot.query
            }
            phase = snapshot.isEmpty ? .empty : .ready(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func clear() {
        generation += 1
        query = ""
        phase = .idle
    }

    func retry() async {
        guard !query.isEmpty else {
            phase = .idle
            return
        }
        await search(query)
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        if let serviceError = error as? IPadE36SearchServiceError {
            switch serviceError {
            case .emptyQuery:
                phase = .idle
                return
            case .noWorkspace:
                phase = .permission(.noWorkspace)
                return
            case .unreadableResponse:
                phase = .failed(.unavailable)
                return
            }
        }
        let failure = IPadScreenFailure.from(error)
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            phase = .permission(failure)
        case .unavailable, .request:
            phase = .failed(failure)
        }
    }
}
