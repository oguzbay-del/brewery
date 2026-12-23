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

/// Why a stage, stock or tasting note write did not happen.
enum IPadE15Notice: Equatable, Sendable {
    /// `409`: the batch state does not allow the write.
    case conflict
    /// `412`: the batch changed.
    case stale
    /// `403`.
    case forbidden
    case failed
}

/// The stage order of a batch. The server checks every move.
enum IPadE15Stage {
    static let order = ["planned", "brewing", "fermenting", "conditioning", "packaging", "completed"]

    static func next(after stage: String) -> String? {
        guard let index = order.firstIndex(of: stage), index + 1 < order.count else { return nil }
        return order[index + 1]
    }

    /// A completed or cancelled batch cannot be cancelled.
    static func canCancel(_ stage: String) -> Bool {
        next(after: stage) != nil
    }
}

@MainActor
@Observable
final class IPadE15BatchSummaryStore {
    let batchID: String
    private(set) var phase: IPadE15BatchSummaryPhase = .idle
    private(set) var isSaving = false
    private(set) var notice: IPadE15Notice?
    private(set) var deduction: IPadE15Deduction?
    private(set) var isStockOn = false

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
            return
        }
        // A failed module read hides the stock button.
        let stockOn = (try? await service.stockModuleOn()) ?? false
        guard current == generation else { return }
        isStockOn = stockOn
    }

    func reload() async {
        await load()
    }

    /// Sends one actual amount. The server returns the new summary, and the screen shows it.
    func save(_ input: IPadE15ActualInput) async {
        guard !isSaving else { return }
        isSaving = true
        defer { isSaving = false }
        generation += 1
        let current = generation
        do {
            let summary = try await service.saveActual(input, batchID: batchID)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = summary.isEmpty ? .empty : .ready(summary)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    /// Moves the batch to `stage`: the next stage or `cancelled`.
    func move(to stage: String) async {
        guard case .ready(let summary) = phase, let version = summary.version else { return }
        await act {
            phase = .ready(try await service.transition(batchID: batchID, toStage: stage, version: version))
        }
    }

    func deductStock() async {
        await act {
            deduction = try await service.deductStock(batchID: batchID)
        }
    }

    func saveTastingNote(_ note: String) async {
        guard case .ready(let summary) = phase, let version = summary.version else { return }
        await act {
            phase = .ready(try await service.saveTastingNote(note, batchID: batchID, version: version))
        }
    }

    /// Runs one write. A failed write keeps the screen, shows a message and reads the batch again.
    private func act(_ operation: @MainActor () async throws -> Void) async {
        guard !isSaving else { return }
        isSaving = true
        defer { isSaving = false }
        notice = nil
        generation += 1
        do {
            try await operation()
        } catch is CancellationError {
            return
        } catch {
            notice = Self.notice(for: error)
            await refresh()
        }
    }

    /// Reads the batch again without a loading state. A failed read keeps the old values.
    private func refresh() async {
        let current = generation
        guard let summary = try? await service.summary(batchID: batchID), current == generation else { return }
        phase = summary.isEmpty ? .empty : .ready(summary)
    }

    private static func notice(for error: any Error) -> IPadE15Notice {
        switch APIError.unwrap(error)?.status {
        case 403: .forbidden
        case 409: .conflict
        case 412: .stale
        default: .failed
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
