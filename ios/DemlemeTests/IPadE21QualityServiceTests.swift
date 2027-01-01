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
        let idempotencyKey: String?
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
                body: String(data: bodyData, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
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
        if request.method == .put {
            return (response, HTTPBody(resultJSON))
        }
        if request.method == .post {
            var created = HTTPResponse(status: .created)
            created.headerFields[.contentType] = "application/json"
            return (created, HTTPBody(releaseJSON))
        }
        return (response, HTTPBody(overviewJSON))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"business","name":"Brewery","region":"us","status":"active",\
        "permissions":["batch.quality.read","batch.quality.write"],"shares":[]}]}
        """
    }

    private var overviewJSON: String {
        """
        {"batch_id":"0192f1c0-7a3b-7000-8000-00000000000e",\
        "limits":[{"parameter":"og","unit":"sg","min":1.048,"max":1.054}],\
        "release":null,"release_state":"pending",\
        "results":[\
        {"deviation_id":null,"measured_at":"2026-12-01T09:00:00Z","method":null,"note":null,\
        "parameter":"og","outcome":"pass","unit":"sg","value":1.05},\
        {"deviation_id":"0192f1c0-7a3b-7000-8000-00000000000d","measured_at":"2026-12-02T09:00:00Z",\
        "method":"hydrometer","note":null,"parameter":"og","outcome":"fail","unit":"sg","value":1.056}]}
        """
    }

    private var resultJSON: String {
        """
        {"deviation_id":null,"measured_at":"2026-12-03T09:00:00Z","method":null,"note":null,\
        "parameter":"og","outcome":"pass","unit":"sg","value":1.051}
        """
    }

    private var releaseJSON: String {
        """
        {"decided_at":"2026-12-03T10:00:00Z","decided_by":"0192f1c0-7a3b-7000-8000-00000000000e",\
        "decision":"released","reason":null}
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

        #expect(overview.limits.count == 1)
        #expect(overview.limits.first?.minimum == 1.048)
        #expect(overview.releaseState == "pending")
        #expect(overview.release == nil)
        // The newer result supersedes the older one of the same parameter.
        #expect(overview.results.count == 1)
        #expect(overview.results.first?.parameter == "og")
        #expect(overview.results.first?.value == 1.056)
        #expect(overview.results.first?.passed == false)
        #expect(overview.hasFailedResult)

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "GET")
        #expect(record.path.contains("/quality"))
    }

    @Test func saveResultsSendsPutPerParameterWithValueUnitAndTime() async throws {
        let transport = QualityTransport()
        let service = makeService(transport)
        try await service.saveResults(
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e",
            results: [QualityResultInput(parameter: "og", value: 1.051, unit: "sg")]
        )

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "PUT")
        #expect(record.path.hasSuffix("/quality/results/og"))
        let data = try #require(record.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: data) as? [String: Any]
        )
        #expect((json["value"] as? NSNumber)?.doubleValue == 1.051)
        #expect(json["unit"] as? String == "sg")
        #expect(json["measured_at"] is String)
    }

    @Test func releaseSendsPostWithDecisionAndIdempotencyKey() async throws {
        let transport = QualityTransport()
        let service = makeService(transport)
        try await service.release(
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e"
        )

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/quality/release"))
        #expect(record.idempotencyKey?.isEmpty == false)
        let data = try #require(record.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: data) as? [String: Any]
        )
        #expect(json["decision"] as? String == "released")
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
