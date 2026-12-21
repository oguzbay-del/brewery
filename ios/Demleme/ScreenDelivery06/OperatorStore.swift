import Foundation
import Observation

protocol OperatorBoardService: Sendable {
    func board() async throws -> OperatorScreenModel
    func acknowledge(alertID: String) async throws -> OperatorScreenModel
}

protocol RequestIDProviding {
    var requestID: String? { get }
}

extension APIError: RequestIDProviding {
    var requestID: String? { requestId }
}

@MainActor
@Observable
final class OperatorStore {
    private(set) var phase: DeliveryScreenState<OperatorScreenModel> = .loading

    @ObservationIgnored private let service: any OperatorBoardService
    @ObservationIgnored private var generation = 0

    init(service: any OperatorBoardService) {
        self.service = service
    }

    func load() async {
        _ = await readBoard(showLoading: true)
    }

    /// The live board refreshes sequentially and stops when its view task is cancelled.
    /// A signed-out or forbidden response stops polling rather than retrying indefinitely.
    func monitor(wait: @Sendable () async throws -> Void) async {
        guard await readBoard(showLoading: true) else { return }
        while !Task.isCancelled {
            do {
                try await wait()
            } catch {
                return
            }
            guard await readBoard(showLoading: false) else { return }
        }
    }

    private func readBoard(showLoading: Bool) async -> Bool {
        guard !Task.isCancelled else { return false }
        let previous = phase
        generation += 1
        let current = generation
        if showLoading { phase = .loading }
        do {
            let board = try await service.board()
            try Task.checkCancellation()
            guard current == generation else { return false }
            phase = board.isEmpty ? .empty : .ready(board)
            return true
        } catch {
            guard current == generation else { return false }
            if Task.isCancelled || error is CancellationError {
                phase = previous
                return false
            }
            apply(error)
            let status = APIError.unwrap(error)?.status
            return status != 401 && status != 403
        }
    }

    func acknowledge(_ alert: OperatorAlert) async {
        guard case let .ready(board) = phase, board.canWrite else { return }
        let previous = phase
        generation += 1
        let current = generation
        do {
            let updated = try await service.acknowledge(alertID: alert.id)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = updated.isEmpty ? .empty : .ready(updated)
        } catch {
            guard current == generation else { return }
            apply(error, restoring: previous)
        }
    }

    private func apply(_ error: any Error, restoring previous: DeliveryScreenState<OperatorScreenModel> = .loading) {
        if error is CancellationError {
            phase = previous
            return
        }
        phase = .failed(requestID: Self.requestID(from: error))
    }

    private static func requestID(from error: any Error) -> String? {
        (error as? any RequestIDProviding)?.requestID
    }
}
