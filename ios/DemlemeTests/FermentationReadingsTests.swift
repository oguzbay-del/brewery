@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

@MainActor
struct FermentationReadingsTests {
    private static let page = """
    {"items":[
    {"id":"m1","batch_id":"b1","kind":"sg","value":1.052,"source":"manual","measured_at":"2026-12-01T10:00:00Z"},
    {"id":"m2","batch_id":"b1","kind":"sg","value":1.013,"source":"device","measured_at":"2026-12-06T10:00:00Z"}]}
    """

    private func store(_ transport: DailyTransport) -> FermentationReadingsStore {
        let services = DailyTransport.services(transport)
        return FermentationReadingsStore(
            service: LiveFermentationReadingsService(api: services.api, workspace: services.workspace),
            batchID: "b1"
        )
    }

    @Test("The readings show newest first")
    func order() async {
        let model = store(DailyTransport(["measurement_list": (200, Self.page)]))

        await model.reload()

        guard case let .ready(data) = model.load else {
            Issue.record("not ready")
            return
        }
        #expect(data.readings.map(\.id) == ["m2", "m1"])
    }

    @Test("A submit sends one manual reading and loads the list again")
    func submit() async throws {
        let transport = DailyTransport([
            "measurement_list": (200, Self.page),
            "measurement_create": (200, "{}"),
        ])
        let model = store(transport)
        model.kind = .temperature
        model.valueText = "18,5"

        await model.submit()

        let body = try #require(await transport.requests("measurement_create").first?.body)
        #expect(body.contains("\"kind\":\"temp_c\""))
        #expect(body.contains("\"value\":18.5"))
        #expect(model.valueText.isEmpty)
        #expect(await transport.requests("measurement_list").count == 1)
    }

    @Test("The read asks for the newest readings first")
    func newestPage() async {
        let transport = PathRecorder(base: DailyTransport(["measurement_list": (200, Self.page)]))
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let service = LiveFermentationReadingsService(api: api, workspace: WorkspaceResolver(api: api))

        _ = try? await service.readings(batchID: "b1")

        let paths = await transport.paths
        #expect(paths.contains { $0.contains("/measurements?") && $0.contains("sort=-measured_at") })
    }

    @Test("A retry of the same reading sends the same id")
    func retryID() async throws {
        let transport = DailyTransport(["measurement_create": (500, "{}")])
        let model = store(transport)
        model.valueText = "1.012"

        await model.submit()
        await model.submit()
        model.valueText = "1.011"
        await model.submit()

        let ids = try await transport.requests("measurement_create").map { request -> String in
            let body = try #require(JSONSerialization.jsonObject(with: Data(request.body.utf8)) as? [String: Any])
            let item = try #require((body["items"] as? [[String: Any]])?.first)
            return try #require(item["id"] as? String)
        }
        #expect(ids.count == 3)
        #expect(ids[0] == ids[1])
        #expect(ids[1] != ids[2])
    }

    @Test("A refused save keeps the typed value")
    func refused() async {
        let model = store(DailyTransport(["measurement_create": (403, "{}")]))
        model.valueText = "1.012"

        await model.submit()

        #expect(model.saveFailed)
        #expect(model.valueText == "1.012")
    }
}

/// Records the request paths and lets `base` answer.
private actor PathRecorder: ClientTransport {
    private(set) var paths: [String] = []
    private let base: DailyTransport

    init(base: DailyTransport) {
        self.base = base
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        paths.append(request.path ?? "")
        return try await base.send(request, body: body, baseURL: baseURL, operationID: operationID)
    }
}
