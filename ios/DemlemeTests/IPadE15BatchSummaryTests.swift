@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import XCTest

private actor BatchActionTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let path: String
        let body: Data
        let ifMatch: String?
        let idempotencyKey: String?
    }

    private(set) var writes: [Record] = []
    private let failure: Int?

    init(failure: Int? = nil) {
        self.failure = failure
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let path = request.path ?? ""
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        if request.method == .get, path.hasSuffix("/actuals") {
            return (response, HTTPBody(Self.actuals))
        }
        if request.method == .get {
            return (response, HTTPBody(Self.summary))
        }
        let data = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        writes.append(
            Record(
                method: request.method.rawValue,
                path: path,
                body: data,
                ifMatch: request.headerFields[HTTPField.Name("If-Match")!],
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )
        if let failure {
            response.status = .init(code: failure)
            response.headerFields[.contentType] = "application/problem+json"
            return (response, HTTPBody(#"{"code":"conflict","status":\#(failure)}"#))
        }
        if path.contains("/actuals/") {
            return (response, HTTPBody(Self.actual))
        }
        return (response, HTTPBody(path.hasSuffix("/stock-deduction") ? Self.deduction : Self.batch))
    }

    private static let actual = """
    {"id":"a-1","line_kind":"fermentable","line_id":"l-1","actual_amount_kg":4.5,"notes":"Second bag",
    "updated_at":"2026-11-28T09:00:00Z","version":1}
    """

    private static let actuals = """
    {"items":[\(actual)],"next_cursor":null}
    """

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":[],"shares":[]}]}
    """

    private static let batch = """
    {"id":"0192f1c0-7a3b-7000-8000-00000000000d","code":"B-0001","name":"Pale",
    "recipe_id":"0192f1c0-7a3b-7000-8000-00000000000e",
    "recipe_version_id":"0192f1c0-7a3b-7000-8000-00000000000f","recipe_version_number":1,
    "stage":"brewing","version":4,"created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z"}
    """

    private static let summary = """
    {"batch":{"id":"b-1","code":"B-0001","stage":"planned","version":3,"tasting_note":"Dry"},
    "plan":{"og_sg":1.05},"steps":{"done":0,"total":0}}
    """

    private static let deduction = """
    {"batch_id":"0192f1c0-7a3b-7000-8000-00000000000d",
    "movements":[{"id":"m-1","lot_id":"l-1","kind":"consume","quantity":-4.6,
    "occurred_at":"2026-11-20T10:00:00Z","created_at":"2026-11-20T10:00:00Z"}],
    "skipped":[{"amount":0.1,"reason":"no_lot"}],
    "warnings":[{"kind":"negative_stock","ingredient_id":"i-1","ingredient_name":"Cascade","quantity":-0.2}]}
    """
}

final class IPadE15BatchActionTests: XCTestCase {
    func testNextStageForEachStage() {
        let next = IPadE15Stage.order.map { IPadE15Stage.next(after: $0) }

        XCTAssertEqual(next, ["brewing", "fermenting", "conditioning", "packaging", "completed", nil])
        XCTAssertNil(IPadE15Stage.next(after: "cancelled"))
        XCTAssertFalse(IPadE15Stage.canCancel("completed"))
    }

    func testTransitionSendsTheRawIfMatch() async throws {
        let transport = BatchActionTransport()

        _ = try await Self.service(transport).transition(batchID: "b-1", toStage: "brewing", version: 3)

        let writes = await transport.writes
        XCTAssertEqual(writes.map(\.ifMatch), ["\"3\""])
        XCTAssertNotNil(writes.first?.idempotencyKey)
        XCTAssertEqual(try Self.object(writes.first?.body), ["to_stage": "brewing"])
    }

    func testTastingNotePatchHasOnlyTheNote() async throws {
        let transport = BatchActionTransport()

        let summary = try await Self.service(transport).saveTastingNote("Crisp", batchID: "b-1", version: 3)

        let writes = await transport.writes
        XCTAssertEqual(writes.map(\.method), ["PATCH"])
        XCTAssertEqual(writes.map(\.ifMatch), ["\"3\""])
        XCTAssertEqual(try Self.object(writes.first?.body), ["tasting_note": "Crisp"])
        XCTAssertEqual(summary.tastingNote, "Dry")
        XCTAssertEqual(summary.version, 3)
    }

    func testActualAmountKeepsTheStoredNote() async throws {
        let transport = BatchActionTransport()
        let input = IPadE15ActualInput(lineKind: "fermentable", lineID: "l-1", amountKg: 4.6)

        _ = try await Self.service(transport).saveActual(input, batchID: "b-1")

        let writes = await transport.writes
        let body = try XCTUnwrap(writes.first?.body)
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: body) as? [String: Any])
        XCTAssertEqual(object["notes"] as? String, "Second bag")
        XCTAssertEqual((object["actual_amount_kg"] as? NSNumber)?.doubleValue, 4.6)
    }

    func testDeductionResultIsRead() async throws {
        let transport = BatchActionTransport()

        let result = try await Self.service(transport).deductStock(batchID: "b-1")

        XCTAssertEqual(result.movements, [.init(id: "m-1", lotID: "l-1", quantity: -4.6)])
        XCTAssertEqual(result.skipped, [.init(reason: "no_lot", amount: 0.1)])
        XCTAssertEqual(result.warnings, [.init(ingredientName: "Cascade", quantity: -0.2)])
        let writes = await transport.writes
        XCTAssertNotNil(writes.first?.idempotencyKey)
    }

    @MainActor
    func testRejectedWriteShowsAMessageAndReadsTheBatchAgain() async {
        for (status, notice) in [(403, IPadE15Notice.forbidden), (409, .conflict), (412, .stale)] {
            let transport = BatchActionTransport(failure: status)
            let store = IPadE15BatchSummaryStore(service: Self.service(transport), batchID: "b-1")
            await store.load()

            await store.move(to: "brewing")

            XCTAssertEqual(store.notice, notice)
            guard case .ready(let summary) = store.phase else {
                return XCTFail("Expected the ready phase, got \(store.phase)")
            }
            XCTAssertEqual(summary.stage, "planned")
        }
    }

    private static func service(_ transport: BatchActionTransport) -> LiveIPadE15BatchSummaryService {
        LiveIPadE15BatchSummaryService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
    }

    private static func object(_ data: Data?) throws -> [String: String] {
        try JSONDecoder().decode([String: String].self, from: XCTUnwrap(data))
    }
}
