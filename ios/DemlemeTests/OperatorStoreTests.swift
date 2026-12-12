@testable import Demleme
import Foundation
import Testing

@MainActor
struct OperatorStoreTests {
    @Test func initialPhaseIsLoading() {
        let store = OperatorStore(service: FakeOperatorBoardService(boardResult: .success(.sample())))
        if case .loading = store.phase {} else {
            Issue.record("expected loading")
        }
    }

    @Test func loadShowsReadyForANonEmptyBoard() async {
        let board = OperatorScreenModel.sample(canWrite: true)
        let store = OperatorStore(service: FakeOperatorBoardService(boardResult: .success(board)))
        await store.load()
        #expect(store.phase.readyValue == board)
    }

    @Test func loadShowsEmptyForAnEmptyBoard() async {
        let board = OperatorScreenModel(
            operatorName: "Operator",
            alerts: [],
            tanks: [],
            canWrite: false
        )
        let store = OperatorStore(service: FakeOperatorBoardService(boardResult: .success(board)))
        await store.load()
        #expect(store.phase.isEmpty)
    }

    @Test func loadShowsFailedWithRequestID() async {
        let error = FakeRequestError(requestID: "req-123")
        let store = OperatorStore(service: FakeOperatorBoardService(boardResult: .failure(error)))
        await store.load()
        #expect(store.phase.failedRequestID == "req-123")
    }

    @Test func acknowledgeDoesNothingWhenCanWriteIsFalse() async {
        let board = OperatorScreenModel.sample(canWrite: false)
        let service = FakeOperatorBoardService(boardResult: .success(board))
        let store = OperatorStore(service: service)
        await store.load()
        await store.acknowledge(board.alerts[0])
        #expect(service.acknowledgedAlertIDs.isEmpty)
        #expect(store.phase.readyValue == board)
    }

    @Test func acknowledgeUpdatesTheBoardWhenCanWriteIsTrue() async {
        let board = OperatorScreenModel.sample(canWrite: true)
        let acknowledged = OperatorScreenModel(
            operatorName: board.operatorName,
            alerts: [],
            tanks: board.tanks,
            canWrite: true
        )
        let service = FakeOperatorBoardService(boardResult: .success(board))
        service.acknowledgeResult = .success(acknowledged)
        let store = OperatorStore(service: service)
        await store.load()
        await store.acknowledge(board.alerts[0])
        #expect(service.acknowledgedAlertIDs == ["a1"])
        #expect(store.phase.readyValue == acknowledged)
    }

    @Test func acknowledgeEmptyBoardBecomesEmpty() async {
        let board = OperatorScreenModel.sample(canWrite: true)
        let empty = OperatorScreenModel(
            operatorName: board.operatorName,
            alerts: [],
            tanks: [],
            canWrite: true
        )
        let service = FakeOperatorBoardService(boardResult: .success(board))
        service.acknowledgeResult = .success(empty)
        let store = OperatorStore(service: service)
        await store.load()
        await store.acknowledge(board.alerts[0])
        #expect(store.phase.isEmpty)
    }

    @Test func cancelledAcknowledgeRestoresThePreviousPhase() async {
        let board = OperatorScreenModel.sample(canWrite: true)
        let service = FakeOperatorBoardService(boardResult: .success(board))
        service.acknowledgeResult = .failure(CancellationError())
        let store = OperatorStore(service: service)
        await store.load()
        await store.acknowledge(board.alerts[0])
        #expect(store.phase.readyValue == board)
    }
}

private extension DeliveryScreenState {
    var isEmpty: Bool {
        if case .empty = self { return true }
        return false
    }

    var failedRequestID: String? {
        if case let .failed(requestID) = self { return requestID }
        return nil
    }

    var readyValue: Value? {
        if case let .ready(value) = self { return value }
        return nil
    }
}

private extension OperatorScreenModel {
    static func sample(canWrite: Bool = true) -> OperatorScreenModel {
        OperatorScreenModel(
            operatorName: "Operator",
            alerts: [
                OperatorAlert(
                    id: "a1",
                    priority: 1,
                    label: "Temperature 20.6 °C",
                    detail: "Target 18 ± 1",
                    acknowledged: false,
                    acknowledgedBy: nil
                )
            ],
            tanks: [
                OperatorTank(
                    id: "t1",
                    vessel: "FV4",
                    batch: "Batch #9",
                    stage: "Fermentation",
                    values: [],
                    task: nil,
                    alertPriority: 1
                )
            ],
            canWrite: canWrite
        )
    }
}

private struct FakeRequestError: Error, RequestIDProviding {
    let requestID: String?
}

private final class FakeOperatorBoardService: OperatorBoardService, @unchecked Sendable {
    var boardResult: Result<OperatorScreenModel, any Error>
    var acknowledgeResult: Result<OperatorScreenModel, any Error>?
    private(set) var acknowledgedAlertIDs: [String] = []

    init(boardResult: Result<OperatorScreenModel, any Error>) {
        self.boardResult = boardResult
    }

    func board() async throws -> OperatorScreenModel {
        try boardResult.get()
    }

    func acknowledge(alertID: String) async throws -> OperatorScreenModel {
        acknowledgedAlertIDs.append(alertID)
        if let acknowledgeResult {
            return try acknowledgeResult.get()
        }
        return try boardResult.get()
    }
}
