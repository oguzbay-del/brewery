@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor E22Transport: ClientTransport {
    struct RequestRecord: Sendable {
        let path: String
        let body: String
        let idempotencyKey: String?
    }

    private(set) var records: [RequestRecord] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private let logID = "0192f1c0-7a3b-7000-8000-0000000000d1"
    private let runID = "0192f1c0-7a3b-7000-8000-0000000000e1"
    private let statusCode: HTTPResponse.Status

    init(statusCode: HTTPResponse.Status = .ok) {
        self.statusCode = statusCode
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
            RequestRecord(
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )

        var response = HTTPResponse(status: statusCode)
        response.headerFields[.contentType] = "application/json"

        if path.hasPrefix("/v1/me/session") {
            response = HTTPResponse(status: .ok)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(sessionJSON))
        }
        if statusCode != .ok && statusCode != .created {
            return (response, HTTPBody(errorJSON))
        }
        if path.hasSuffix("/cip-runs"), request.method == .get {
            return (response, HTTPBody(cipLogListJSON))
        }
        if path.hasSuffix("/cip-runs"), request.method == .post {
            response = HTTPResponse(status: .created)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(cipLogJSON))
        }
        if path.hasSuffix("/packaging-runs"), request.method == .post {
            response = HTTPResponse(status: .created)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(packagingRunJSON))
        }
        if path.contains("/packaging-runs/") {
            return (response, HTTPBody(packagingRunJSON))
        }
        throw ProductScreenServiceError.unreadableResponse
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"business","name":"Brewery","region":"us",\
        "status":"active","permissions":["recipe.view"],"shares":[]}]}
        """
    }

    private var cipLogJSON: String {
        """
        {"id":"\(logID)","target_kind":"vessel",\
        "target_ids":["0192f1c0-7a3b-7000-8000-00000000000f"],\
        "program":"caustic-rinse","started_at":"2026-11-20T10:00:00Z",\
        "ended_at":"2026-11-20T10:30:00Z","result":"pass",\
        "created_by":"0192f1c0-7a3b-7000-8000-00000000000e",\
        "chemical":"PBW","concentration":1.0,"temperature":60.0,\
        "note":"cycle complete",\
        "steps":[{"kind":"caustic",\
        "started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-20T10:20:00Z","temperature":75}]}
        """
    }

    private var cipLogListJSON: String {
        """
        {"items":[\(cipLogJSON)]}
        """
    }

    private var packagingRunJSON: String {
        """
        {"id":"\(runID)","batch_id":"0192f1c0-7a3b-7000-8000-0000000000a",\
        "package_type_id":"0192f1c0-7a3b-7000-8000-0000000000d",\
        "planned_volume":20.0,"filled_count":38,"filled_volume":19.0,\
        "loss_volume":1.0,"container_ids":["0192f1c0-7a3b-7000-8000-00000000000f"],\
        "operator_id":"0192f1c0-7a3b-7000-8000-00000000000e",\
        "created_at":"2026-12-03T09:00:00Z","lot_id":null}
        """
    }

    private var errorJSON: String {
        """
        {"type":"about:blank","title":"Forbidden","status":403,"code":"forbidden",\
        "detail":"no permission","request_id":"req-1"}
        """
    }
}

struct IPadE22CipPackagingServiceTests {
    private func service(on transport: E22Transport) -> LiveIPadE22CipPackagingService {
        LiveIPadE22CipPackagingService(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
    }

    private func date(_ text: String) throws -> Date {
        try #require(ISO8601DateFormatter().date(from: text))
    }

    @Test func listCipLogsUsesCipLogListPath() async throws {
        let transport = E22Transport()
        let logs = try await service(on: transport).listCipLogs()
        #expect(logs.count == 1)
        #expect(logs.first?.id == "0192f1c0-7a3b-7000-8000-0000000000d1")
        #expect(logs.first?.targetKind == "vessel")
        #expect(logs.first?.targetIDs == ["0192f1c0-7a3b-7000-8000-00000000000f"])
        #expect(logs.first?.program == "caustic-rinse")
        #expect(logs.first?.result == "pass")
        #expect(logs.first?.note == "cycle complete")
        #expect(logs.first?.steps.map(\.kind) == ["caustic"])
        #expect(logs.first?.steps.first?.temperature == 75)
        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.path.hasSuffix("/cip-runs"))
    }

    @Test func createCipLogSendsIdempotencyAndBody() async throws {
        let transport = E22Transport()
        let start = try date("2026-11-20T10:00:00Z")
        let end = try date("2026-11-20T10:30:00Z")
        let log = try await service(on: transport).createCipLog(
            CipLogCreateRequest(
                targetKind: "vessel",
                targetIDs: ["0192f1c0-7a3b-7000-8000-00000000000f"],
                program: "caustic-rinse",
                startedAt: start,
                endedAt: end,
                result: "pass",
                chemical: "PBW",
                concentration: 1.0,
                temperature: 60.0,
                note: "cycle complete"
            )
        )
        #expect(log.id == "0192f1c0-7a3b-7000-8000-0000000000d1")
        #expect(log.program == "caustic-rinse")
        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.path.hasSuffix("/cip-runs"))
        #expect(request.idempotencyKey != nil)
        let body = try #require(request.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["target_kind"] as? String == "vessel")
        #expect(json["target_ids"] as? [String] == ["0192f1c0-7a3b-7000-8000-00000000000f"])
        #expect(json["program"] as? String == "caustic-rinse")
        #expect(json["result"] as? String == "pass")
        #expect((json["concentration"] as? NSNumber)?.doubleValue == 1.0)
        #expect((json["temperature"] as? NSNumber)?.doubleValue == 60.0)
        #expect(json["chemical"] as? String == "PBW")
        #expect(json["note"] as? String == "cycle complete")
        let started = try #require(json["started_at"] as? String)
        #expect(started.hasPrefix("2026-11-20T10:00:00"))
        let ended = try #require(json["ended_at"] as? String)
        #expect(ended.hasPrefix("2026-11-20T10:30:00"))
        #expect(json["vessel_id"] == nil)
        #expect(json["notes"] == nil)
    }

    @Test func createPackagingRunSendsIdempotencyAndBody() async throws {
        let transport = E22Transport()
        let run = try await service(on: transport).createPackagingRun(
            PackagingRunCreateRequest(
                batchID: "0192f1c0-7a3b-7000-8000-0000000000a",
                packageTypeID: "0192f1c0-7a3b-7000-8000-0000000000d",
                plannedVolume: 20.0
            )
        )
        #expect(run.id == "0192f1c0-7a3b-7000-8000-0000000000e1")
        #expect(run.plannedVolume == 20.0)
        #expect(run.filledCount == 38)
        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.path.hasSuffix("/packaging-runs"))
        #expect(request.idempotencyKey != nil)
        let body = try #require(request.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["batch_id"] as? String == "0192f1c0-7a3b-7000-8000-0000000000a")
        #expect(json["package_type_id"] as? String == "0192f1c0-7a3b-7000-8000-0000000000d")
        #expect((json["planned_volume"] as? NSNumber)?.doubleValue == 20.0)
        #expect(json["package_count"] == nil)
        #expect(json["packaged_volume_l"] == nil)
    }

    @Test func getPackagingRunUsesIdPath() async throws {
        let transport = E22Transport()
        let run = try await service(on: transport).getPackagingRun(
            id: "0192f1c0-7a3b-7000-8000-0000000000e1"
        )
        #expect(run.id == "0192f1c0-7a3b-7000-8000-0000000000e1")
        #expect(run.batchID == "0192f1c0-7a3b-7000-8000-0000000000a")
        #expect(run.packageTypeID == "0192f1c0-7a3b-7000-8000-0000000000d")
        #expect(run.plannedVolume == 20.0)
        #expect(run.filledCount == 38)
        #expect(run.filledVolume == 19.0)
        #expect(run.lossVolume == 1.0)
        let records = await transport.records
        let request = try #require(records.last)
        let runPath = "/packaging-runs/0192f1c0-7a3b-7000-8000-0000000000e1"
        #expect(request.path.contains(runPath))
    }

    @Test @MainActor func forbiddenMapsToPermissionDenied() async throws {
        let transport = E22Transport(statusCode: .forbidden)
        let store = IPadE22CipPackagingStore()
        await store.load(service(on: transport))
        #expect(store.permissionDenied)
    }
}
