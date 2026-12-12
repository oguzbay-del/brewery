@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor QualityTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let path: String
        let body: String
    }

    private(set) var records: [Record] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private let qualityStatus: HTTPResponse.Status

    init(qualityStatus: HTTPResponse.Status = .ok) {
        self.qualityStatus = qualityStatus
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let bodyData = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        let path = request.path ?? ""
        records.append(
            Record(
                method: request.method.rawValue,
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? ""
            )
        )

        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(sessionJSON))
        }
        if qualityStatus != .ok {
            return (HTTPResponse(status: qualityStatus), HTTPBody(errorJSON))
        }
        return (response, HTTPBody(overviewJSON))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"business","name":"Brewery","region":"us","status":"active",\
        "permissions":["batch.quality.read","batch.quality.write"]}]}
        """
    }

    private var overviewJSON: String {
        """
        {"batch_id":"0192f1c0-7a3b-7000-8000-00000000000e",\
        "specification":[{"metric":"og","unit":"SG","minimum":1.048,"maximum":1.056,"target":1.052}],\
        "results":[{"metric":"og","unit":"SG","value":1.05,"within_specification":true}],\
        "release":{"state":"pending","released_by":null,"released_at":null,"notes":null}}
        """
    }

    private var errorJSON: String {
        """
        {"code":"permission_denied","request_id":"0192f1c0-7a3b-7000-8000-0000000000ff"}
        """
    }
}

struct IPadE21QualityServiceTests {
    private func makeService(_ transport: QualityTransport) -> LiveIPadE21QualityService {
        LiveIPadE21QualityService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
    }

    @Test func loadRequestsQualityAndDecodesOverview() async throws {
        let transport = QualityTransport()
        let service = makeService(transport)
        let overview = try await service.load(
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e"
        )

        #expect(overview.specification.count == 1)
        #expect(overview.results.first?.metric == "og")
        #expect(overview.results.first?.withinSpecification == true)
        #expect(overview.release?.state == "pending")

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "GET")
        #expect(record.path.contains("/quality"))
    }

    @Test func saveResultsSendsPutWithMetricAndValue() async throws {
        let transport = QualityTransport()
        let service = makeService(transport)
        try await service.saveResults(
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e",
            results: [QualityResultInput(metric: "og", value: 1.051)]
        )

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "PUT")
        #expect(record.path.contains("/quality"))
        let data = try #require(record.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: data) as? [String: Any]
        )
        let results = try #require(json["results"] as? [[String: Any]])
        #expect(results.first?["metric"] as? String == "og")
        #expect((results.first?["value"] as? NSNumber)?.doubleValue == 1.051)
    }

    @Test func releaseSendsPost() async throws {
        let transport = QualityTransport()
        let service = makeService(transport)
        try await service.release(
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e"
        )

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "POST")
        #expect(record.path.contains("/quality"))
    }

    @MainActor
    @Test func forbiddenLoadMarksPermissionDenied() async {
        let transport = QualityTransport(qualityStatus: .forbidden)
        let store = IPadE21QualityStore(
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e",
            service: makeService(transport)
        )
        await store.load()
        #expect(store.permissionDenied)
    }

    @MainActor
    @Test func serverErrorLoadShowsFailed() async {
        let transport = QualityTransport(qualityStatus: .internalServerError)
        let store = IPadE21QualityStore(
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e",
            service: makeService(transport)
        )
        await store.load()
        #expect(!store.permissionDenied)
        var failed = false
        if case .failed = store.state {
            failed = true
        }
        #expect(failed)
    }
}
