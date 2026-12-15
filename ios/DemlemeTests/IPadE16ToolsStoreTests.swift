import XCTest

@testable import Demleme

@MainActor
final class IPadE16ToolsStoreTests: XCTestCase {
    func testRunShowsServerResult() async {
        let result = IPadToolResult(
            tool: .gravityConvert,
            primary: IPadToolValue(
                key: "value",
                label: UiText.text("fermentation.value_label"),
                value: "12,39",
                unit: nil
            ),
            rows: []
        )
        let store = IPadE16ToolsStore(service: FakeToolsService(outcome: .result(result)))

        await store.run(Self.convertRequest)

        XCTAssertEqual(store.phase, .result(result))
    }

    func testRunShowsEmptyWhenTheAnswerHasNoValue() async {
        let store = IPadE16ToolsStore(service: FakeToolsService(outcome: .empty))

        await store.run(Self.convertRequest)

        XCTAssertEqual(store.phase, .empty)
    }

    func testRunShowsFailureWhenTheRequestFails() async {
        let store = IPadE16ToolsStore(service: FakeToolsService(outcome: .requestFailure))

        await store.run(Self.convertRequest)

        guard case .failed = store.phase else {
            return XCTFail("Expected the failed phase, got \(store.phase)")
        }
    }

    func testRunShowsPermissionWhenTheWorkspaceIsMissing() async {
        let store = IPadE16ToolsStore(service: FakeToolsService(outcome: .noWorkspace))

        await store.run(Self.convertRequest)

        XCTAssertEqual(store.phase, .permission(.noWorkspace))
    }

    func testResetClearsTheAnswer() async {
        let result = IPadToolResult(
            tool: .gravityConvert,
            primary: IPadToolValue(
                key: "value",
                label: UiText.text("fermentation.value_label"),
                value: "12,39",
                unit: nil
            ),
            rows: []
        )
        let store = IPadE16ToolsStore(service: FakeToolsService(outcome: .result(result)))
        await store.run(Self.convertRequest)

        store.reset()

        XCTAssertEqual(store.phase, .idle)
    }

    private static let convertRequest = IPadToolRequest(
        tool: .gravityConvert,
        numbers: [.reading: 1.05],
        fromUnit: "sg",
        toUnit: "plato"
    )
}

private struct FakeToolsService: IPadE16ToolsService {
    enum Outcome: Sendable {
        case result(IPadToolResult)
        case empty
        case noWorkspace
        case requestFailure
    }

    let outcome: Outcome

    func run(_ request: IPadToolRequest) async throws -> IPadToolResult {
        switch outcome {
        case .result(let result):
            return result
        case .empty:
            return IPadToolResult(tool: request.tool, primary: nil, rows: [])
        case .noWorkspace:
            throw IPadE16ToolsServiceError.noWorkspace
        case .requestFailure:
            throw FakeToolsError.request
        }
    }
}

private enum FakeToolsError: Error, Sendable {
    case request
}
