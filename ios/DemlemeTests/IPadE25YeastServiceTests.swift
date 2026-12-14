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
        "permissions":["yeast.view","yeast.manage"]}]}
        """
    }

    private var listJSON: String {
        """
        {"harvests":[{"id":"0192f1c0-7a3b-7000-8000-00000000000f","name":"House strain",\
        "harvested_at":"2026-11-20","volume_l":0.5,"notes":null}]}
        """
    }

    private var harvestJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-000000000010","name":"New harvest",\
        "harvested_at":"2026-11-21","volume_l":1.0,"notes":"first pull"}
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
        #expect(harvests.first?.name == "House strain")
        #expect(harvests.first?.volumeL == 0.5)

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "GET")
        #expect(request.path.contains("yeast"))
        #expect(request.idempotencyKey == nil)
    }

    @Test func harvestCreateSendsBodyAndIdempotency() async throws {
        let transport = YeastTransport()
        let service = makeService(transport)
        let harvest = try await service.create(
            YeastHarvestCreateRequest(name: "New harvest", volumeL: 1.0, notes: "first pull")
        )

        #expect(harvest.name == "New harvest")
        #expect(harvest.volumeL == 1.0)

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "POST")
        #expect(request.path.contains("yeast"))
        #expect(request.idempotencyKey != nil)

        let body = try #require(request.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["name"] as? String == "New harvest")
        #expect((json["volume_l"] as? NSNumber)?.doubleValue == 1.0)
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
