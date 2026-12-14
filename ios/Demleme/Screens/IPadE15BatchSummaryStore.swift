import Foundation
import Observation

enum IPadE15BatchSummaryFailure: Equatable, Sendable {
    case signInRequired
    case forbidden
    case noWorkspace
    case unavailable
    case request

    var isPermission: Bool {
        switch self {
        case .signInRequired, .forbidden, .noWorkspace: true
        case .unavailable, .request: false
        }
    }
}

enum IPadE15BatchSummaryPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case ready(IPadE15BatchSummary)
    case failed(IPadE15BatchSummaryFailure)
}

@MainActor
@Observable
final class IPadE15BatchSummaryStore {
    let batchID: String
    private(set) var phase: IPadE15BatchSummaryPhase = .idle
    private(set) var isSaving = false

    @ObservationIgnored private let service: any IPadE15BatchSummaryService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE15BatchSummaryService, batchID: String) {
        self.service = service
        self.batchID = batchID
    }

    func loadIfNeeded() async {
        guard case .idle = phase else { return }
        await load()
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let summary = try await service.summary(batchID: batchID)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = summary.isEmpty ? .empty : .ready(summary)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load()
    }

    /// Sends one actual value. The server returns the new summary, and the screen shows it.
    func save(actual value: Double, for line: IPadE15Line) async {
        guard !isSaving else { return }
        isSaving = true
        defer { isSaving = false }
        generation += 1
        let current = generation
        do {
            let input = IPadE15ActualInput(
                lineKind: line.kind,
                lineID: line.id,
                value: value
            )
            let summary = try await service.saveActual(input, batchID: batchID)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = summary.isEmpty ? .empty : .ready(summary)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        phase = .failed(failure(for: error))
    }

    private func failure(for error: any Error) -> IPadE15BatchSummaryFailure {
        if let serviceError = error as? IPadE15BatchSummaryServiceError {
            switch serviceError {
            case .noWorkspace:
                return .noWorkspace
            case .unreadableResponse:
                return .unavailable
            }
        }
        guard let status = APIError.unwrap(error)?.status else {
            return .unavailable
        }
        switch status {
        case 401:
            return .signInRequired
        case 403:
            return .forbidden
        default:
            return status >= 500 ? .unavailable : .request
        }
    }
}
