@testable import Demleme
import Testing

@MainActor
struct OperatorBoardMonitorTests {
    @Test func successfulRefreshReplacesThePreviousBoard() async {
        let transport = MonitorBoardService(results: [.success(board("FV-1")), .success(board("FV-2"))])
        let delay = MonitorDelay(allowed: 1)
        let store = OperatorStore(service: transport)

        await store.monitor { try await delay.wait() }

        #expect(await transport.readCount == 2)
        if case let .ready(board) = store.phase {
            #expect(board.tanks.map(\.vessel) == ["FV-2"])
        } else {
            Issue.record("Expected the refreshed board")
        }
    }

    @Test func forbiddenRefreshClearsTheOldBoardAndStopsPolling() async {
        let forbidden = APIError.problem(code: "forbidden", status: 403, requestId: "req-e55", title: nil)
        let transport = MonitorBoardService(results: [.success(board("FV-1")), .failure(forbidden)])
        let delay = MonitorDelay(allowed: 2)
        let store = OperatorStore(service: transport)

        await store.monitor { try await delay.wait() }

        #expect(await transport.readCount == 2)
        #expect(await delay.count == 1)
        if case let .failed(requestID) = store.phase {
            #expect(requestID == "req-e55")
        } else {
            Issue.record("Expected the request to fail without displaying the previous board")
        }
    }

    @Test func interruptedDelayDoesNotStartAnotherRequest() async {
        let transport = MonitorBoardService(results: [.success(board("FV-1"))])
        let store = OperatorStore(service: transport)

        await store.monitor { throw CancellationError() }

        #expect(await transport.readCount == 1)
    }

    private func board(_ vessel: String) -> OperatorScreenModel {
        let tank = OperatorTank(id: vessel, vessel: vessel, batch: "Batch", stage: "Active",
                                values: [], task: nil, alertPriority: nil)
        return OperatorScreenModel(operatorName: "Operator", alerts: [], tanks: [tank], canWrite: false)
    }
}

private actor MonitorDelay {
    private let allowed: Int
    private(set) var count = 0

    init(allowed: Int) {
        self.allowed = allowed
    }

    func wait() throws {
        count += 1
        if count > allowed { throw CancellationError() }
    }
}

private actor MonitorBoardService: OperatorBoardService {
    private var results: [Result<OperatorScreenModel, APIError>]
    private(set) var readCount = 0

    init(results: [Result<OperatorScreenModel, APIError>]) {
        self.results = results
    }

    func board() async throws -> OperatorScreenModel {
        readCount += 1
        guard !results.isEmpty else { throw CancellationError() }
        return try results.removeFirst().get()
    }

    func acknowledge(alertID _: String) async throws -> OperatorScreenModel {
        throw CancellationError()
    }
}
