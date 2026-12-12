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
        generation += 1
        let current = generation
        phase = .loading
        do {
            let board = try await service.board()
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = board.isEmpty ? .empty : .ready(board)
        } catch {
            guard current == generation else { return }
            apply(error)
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
