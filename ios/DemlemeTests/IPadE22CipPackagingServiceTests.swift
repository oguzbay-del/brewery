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
        if path.hasSuffix("/cip-logs"), request.method == .get {
            return (response, HTTPBody(cipLogListJSON))
        }
        if path.hasSuffix("/cip-logs"), request.method == .post {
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
        "status":"active","permissions":["cip.log","packaging.write","recipe.view"]}]}
        """
    }

    private var cipLogJSON: String {
        """
        {"id":"\(logID)","vessel_id":"0192f1c0-7a3b-7000-8000-00000000000f",\
        "status":"completed","result":"pass","started_at":"2026-11-20T10:00:00Z",\
        "completed_at":"2026-11-20T10:30:00Z","notes":"cycle complete"}
        """
    }

    private var cipLogListJSON: String {
        """
        {"items":[\(cipLogJSON)]}
        """
    }

    private var packagingRunJSON: String {
        """
        {"id":"\(runID)","batch_id":"0192f1c0-7a3b-7000-8000-00000000000e",\
        "status":"completed","packaged_volume_l":19.5,"package_count":30,"notes":"kegged"}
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

    @Test func listCipLogsUsesCipLogListPath() async throws {
        let transport = E22Transport()
        let logs = try await service(on: transport).listCipLogs()
        #expect(logs.count == 1)
        #expect(logs.first?.id == "0192f1c0-7a3b-7000-8000-0000000000d1")
        #expect(logs.first?.vesselID == "0192f1c0-7a3b-7000-8000-00000000000f")
        #expect(logs.first?.status == "completed")
        #expect(logs.first?.result == "pass")
        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.path.hasSuffix("/cip-logs"))
    }

    @Test func createCipLogSendsIdempotencyAndBody() async throws {
        let transport = E22Transport()
        let log = try await service(on: transport).createCipLog(
            CipLogCreateRequest(vesselID: "v-1", result: "pass", notes: "cycle")
        )
        #expect(log.id == "0192f1c0-7a3b-7000-8000-0000000000d1")
        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.path.hasSuffix("/cip-logs"))
        #expect(request.idempotencyKey != nil)
        let body = try #require(request.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["vessel_id"] as? String == "v-1")
        #expect(json["result"] as? String == "pass")
        #expect(json["notes"] as? String == "cycle")
    }

    @Test func createPackagingRunSendsIdempotencyAndBody() async throws {
        let transport = E22Transport()
        let run = try await service(on: transport).createPackagingRun(
            PackagingRunCreateRequest(
                batchID: "b-1",
                packagedVolumeL: 19.5,
                packageCount: 30,
                notes: "kegged"
            )
        )
        #expect(run.id == "0192f1c0-7a3b-7000-8000-0000000000e1")
        #expect(run.packageCount == 30)
        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.path.hasSuffix("/packaging-runs"))
        #expect(request.idempotencyKey != nil)
        let body = try #require(request.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["batch_id"] as? String == "b-1")
        #expect((json["packaged_volume_l"] as? NSNumber)?.doubleValue == 19.5)
        #expect((json["package_count"] as? NSNumber)?.intValue == 30)
    }

    @Test func getPackagingRunUsesIdPath() async throws {
        let transport = E22Transport()
        let run = try await service(on: transport).getPackagingRun(
            id: "0192f1c0-7a3b-7000-8000-0000000000e1"
        )
        #expect(run.id == "0192f1c0-7a3b-7000-8000-0000000000e1")
        #expect(run.packagedVolumeL == 19.5)
        let records = await transport.records
        let request = try #require(records.last)
        #expect(
            request.path
                .contains("/packaging-runs/0192f1c0-7a3b-7000-8000-0000000000e1")
        )
    }

    @Test @MainActor func forbiddenMapsToPermissionDenied() async throws {
        let transport = E22Transport(statusCode: .forbidden)
        let store = IPadE22CipPackagingStore()
        await store.load(service(on: transport))
        #expect(store.permissionDenied)
    }
}
