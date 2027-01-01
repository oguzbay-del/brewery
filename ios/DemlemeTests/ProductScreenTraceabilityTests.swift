@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor TraceTransport: ClientTransport {
    private(set) var paths: [String] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        paths.append(path)
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(sessionJSON))
        }
        if path.hasSuffix("/trace") {
            return (response, HTTPBody(traceJSON))
        }
        throw ProductScreenServiceError.unreadableResponse
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"Home","region":"us",\
        "status":"active","permissions":["batch.plan","recipe.view"],"shares":[]}]}
        """
    }

    private var traceJSON: String {
        """
        {"lot":{"id":"0192f1c0-7a3b-7000-8000-00000000000d",\
        "ingredient_id":"0192f1c0-7a3b-7000-8000-000000000020",\
        "ingredient_name":"Pilsner malt","ingredient_kind":"fermentable",\
        "lot_code":"LOT-1","unit":"kg","quantity":25.0,\
        "created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z","version":1},\
        "movements":[{"id":"mv-1","lot_id":"0192f1c0-7a3b-7000-8000-00000000000d",\
        "kind":"receive","quantity":25.0,"occurred_at":"2026-11-20T10:00:00Z",\
        "created_at":"2026-11-20T10:00:00Z","reason":"received"}],\
        "batches":[],\
        "containers":{"items":[{"id":"ct-1","serial_number":"KEG-001",\
        "package_type_name":"Keg 30 L","volume_l":30.0,"status":"filled"}]},\
        "generated_at":"2026-11-27T10:00:00Z"}
        """
    }
}

private struct StubLotTraceabilityService: LotTraceabilityService {
    let result: LotTraceabilityResult

    func trace(lotID _: String) async throws -> LotTraceabilityResult {
        result
    }
}

private struct ForbiddenLotTraceabilityService: LotTraceabilityService {
    func trace(lotID _: String) async throws -> LotTraceabilityResult {
        throw APIError.problem(code: "forbidden", status: 403, requestId: "req-403", title: nil)
    }
}

struct ProductScreenTraceabilityServiceTests {
    @Test func lotTraceabilityReadsOneTraceCall() async throws {
        let transport = TraceTransport()
        let service = LiveLotTraceabilityService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.trace(lotID: "0192f1c0-7a3b-7000-8000-00000000000d")

        #expect(result.movements.map(\.id) == ["mv-1"])
        #expect(result.movements.first?.quantity == 25)
        #expect(result.movements.first?.unit == "kg")
        #expect(result.containers.map(\.code) == ["KEG-001"])
        #expect(result.containers.first?.status == "filled")

        let trace = await transport.paths.filter { $0.contains("/stock/lots/") }
        #expect(trace.count == 1)
        #expect(trace[0].hasSuffix("/trace"))
    }
}

@MainActor
struct ProductScreenTraceabilityStoreTests {
    @Test func runTraceabilityProvidesReady() async {
        let result = LotTraceabilityResult(
            movements: [
                LotMovement(
                    id: "mv-1",
                    kind: "intake",
                    quantity: 25,
                    unit: "kg",
                    occurredAt: nil,
                    note: nil
                ),
            ],
            containers: [
                LotContainer(id: "ct-1", code: "KEG-001", status: "filled", location: nil),
            ]
        )
        let store = ProductScreenStore<LotTraceabilityResult>()
        await store.runTraceability(
            service: StubLotTraceabilityService(result: result),
            lotID: "lot-1"
        )
        #expect(store.phase == .ready(result))
    }

    @Test func runTraceabilityMapsForbidden() async {
        let store = ProductScreenStore<LotTraceabilityResult>()
        await store.runTraceability(service: ForbiddenLotTraceabilityService(), lotID: "lot-1")
        #expect(store.phase == .permissionDenied)
    }
}
