@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor YeastTransport: ClientTransport {
    struct RequestRecord: Sendable {
        let method: String
        let path: String
        let body: String
        let idempotencyKey: String?
    }

    private(set) var records: [RequestRecord] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-0000000000c1"
    private let batchID = "0192f1c0-7a3b-7000-8000-0000000000b1"
    private let statusOverride: HTTPResponse.Status?

    init(statusOverride: HTTPResponse.Status? = nil) {
        self.statusOverride = statusOverride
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
                method: request.method.rawValue,
                path: path,
                body: String(bytes: bodyData, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )

        if path.hasPrefix("/v1/me/session") {
            var response = HTTPResponse(status: .ok)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(sessionJSON))
        }
        if let statusOverride {
            var response = HTTPResponse(status: statusOverride)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(problemJSON))
        }
        if request.method == .post {
            var response = HTTPResponse(status: .created)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(harvestJSON))
        }
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(listJSON))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Home","region":"us","status":"active",\
        "permissions":["yeast.view","yeast.manage"],"shares":[]}]}
        """
    }

    private var listJSON: String {
        """
        {"items":[{"amount_ml":250.0,"batch_id":"\(batchID)","generation":2,\
        "harvested_at":"2026-11-28T12:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000f",\
        "notes":null,"parent_harvest_id":null,"strain_id":null,"viability_pct":92.0}],\
        "next_cursor":null}
        """
    }

    private var harvestJSON: String {
        """
        {"amount_ml":120.5,"batch_id":"\(batchID)","generation":3,\
        "harvested_at":"2026-11-29T08:30:00Z","id":"0192f1c0-7a3b-7000-8000-000000000010",\
        "notes":"first pull","parent_harvest_id":null,"strain_id":null,"viability_pct":null}
        """
    }

    private var problemJSON: String {
        """
        {"code":"forbidden","status":403,"title":"Forbidden","type":"about:blank"}
        """
    }
}

struct IPadE25YeastServiceTests {
    private func makeService(_ transport: YeastTransport) -> LiveYeastHarvestService {
        LiveYeastHarvestService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
    }

    @Test func harvestListHitsYeastPathAndDecodes() async throws {
        let transport = YeastTransport()
        let service = makeService(transport)
        let harvests = try await service.list()

        #expect(harvests.count == 1)
        #expect(harvests.first?.amountMl == 250)
        #expect(harvests.first?.generation == 2)
        #expect(harvests.first?.viabilityPct == 92)
        #expect(harvests.first?.batchID == "0192f1c0-7a3b-7000-8000-0000000000b1")

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "GET")
        #expect(request.path.contains("/yeast-harvests"))
        #expect(request.idempotencyKey == nil)
    }

    @Test func harvestCreateSendsBatchPathBodyAndIdempotency() async throws {
        let transport = YeastTransport()
        let service = makeService(transport)
        let batch = "0192f1c0-7a3b-7000-8000-0000000000b1"
        let harvest = try await service.create(
            YeastHarvestCreateRequest(
                batchID: batch,
                harvestedAt: Date(timeIntervalSince1970: 1_795_000_000),
                amountMl: 120.5,
                sourceGeneration: 2,
                viabilityPct: nil,
                notes: "first pull"
            )
        )

        #expect(harvest.amountMl == 120.5)
        #expect(harvest.generation == 3)
        #expect(harvest.notes == "first pull")

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "POST")
        #expect(request.path.contains("/batches/\(batch)/yeast-harvests"))
        #expect(request.idempotencyKey != nil)

        let body = try #require(request.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect((json["amount_ml"] as? NSNumber)?.doubleValue == 120.5)
        #expect((json["source_generation"] as? NSNumber)?.intValue == 2)
        #expect(json["harvested_at"] is String)
        #expect(json["notes"] as? String == "first pull")
    }

    @Test @MainActor func storeMapsPermissionDenied() async {
        let store = IPadE25YeastStore(
            service: FixtureYeastHarvestService(failure: .permissionDenied)
        )
        await store.load()
        #expect(store.authorizationDenied)
    }

    @Test @MainActor func storeMapsFailureToFailedState() async {
        let store = IPadE25YeastStore(
            service: FixtureYeastHarvestService(failure: .failed(requestID: "req-1"))
        )
        await store.load()
        if case let .failed(requestID) = store.state {
            #expect(requestID == "req-1")
        } else {
            Issue.record("expected failed state")
        }
    }
}
