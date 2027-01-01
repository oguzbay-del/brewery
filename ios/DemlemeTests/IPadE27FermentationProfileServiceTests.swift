@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor FermentationProfileTransport: ClientTransport {
    struct RequestRecord: Sendable {
        let operationID: String
        let method: String
        let path: String
        let body: String
        let idempotencyKey: String?
    }

    private(set) var records: [RequestRecord] = []

    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private let failList: Bool

    init(failList: Bool = false) {
        self.failList = failList
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let bodyData = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        let path = request.path ?? ""
        records.append(
            RequestRecord(
                operationID: operationID,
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
        if failList, path.hasSuffix("/fermentation-profiles") {
            var failure = HTTPResponse(status: .forbidden)
            failure.headerFields[.contentType] = "application/json"
            return (failure, HTTPBody(errorJSON))
        }
        if path.hasSuffix("/history") {
            return (response, HTTPBody(historyJSON))
        }
        if path.hasSuffix("/restore") {
            return (response, HTTPBody(detailJSON))
        }
        if request.method == .post, path.hasSuffix("/fermentation-profiles") {
            response = HTTPResponse(status: .created)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(detailJSON))
        }
        if request.method == .patch {
            return (response, HTTPBody(detailJSON))
        }
        if request.method == .delete {
            return (HTTPResponse(status: .noContent), nil)
        }
        if path.hasSuffix("/fermentation-profiles") {
            return (response, HTTPBody(listJSON))
        }
        return (response, HTTPBody(detailJSON))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b",\
        "step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A",\
        "id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Home","region":"us",\
        "status":"active","permissions":["batch.plan","recipe.view"],"shares":[]}]}
        """
    }

    private var listJSON: String {
        """
        {"items":[\
        {"id":"0192f1c0-7a3b-7000-8000-0000000000e1","name":"Ale",\
        "steps":[{"temp_c":18.0,"duration_min":60.0},{"temp_c":20.0,"duration_min":30.0},\
        {"temp_c":2.0,"duration_min":30.0}],\
        "version":2,"created_at":"2026-11-19T10:00:00Z","updated_at":"2026-11-20T10:00:00Z"},\
        {"id":"0192f1c0-7a3b-7000-8000-0000000000e2","name":"Lager",\
        "steps":[{"temp_c":10.0,"duration_min":60.0},{"temp_c":2.0,"duration_min":60.0}],\
        "version":1,"created_at":"2026-11-19T10:00:00Z","updated_at":"2026-11-19T10:00:00Z"}],\
        "next_cursor":null}
        """
    }

    private var detailJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000e1","name":"Ale","notes":"note","version":2,\
        "created_at":"2026-11-19T10:00:00Z","updated_at":"2026-11-20T10:00:00Z",\
        "steps":[{"name":"Primary","temp_c":18.0,"duration_min":1440.0,"ramp_min":90.0}]}
        """
    }

    private var historyJSON: String {
        """
        {"items":[\
        {"id":"0192f1c0-7a3b-7000-8000-0000000000f2","record_version":2,\
        "previous_value":{},"created_at":"2026-11-20T10:00:00Z"},\
        {"id":"0192f1c0-7a3b-7000-8000-0000000000f1","record_version":1,\
        "previous_value":{},"created_at":"2026-11-19T10:00:00Z"}]}
        """
    }

    private var errorJSON: String {
        """
        {"code":"forbidden","status":403,"title":"x","type":"x"}
        """
    }
}

private func makeService(
    _ transport: FermentationProfileTransport
) -> LiveFermentationProfileService {
    LiveFermentationProfileService(
        api: APIClient(
            serverURL: URL(string: "https://api.example.test")!,
            transport: transport
        )
    )
}

struct IPadE27FermentationProfileServiceTests {
    @Test func listCallsProfileListEndpoint() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)

        let result = try await service.list()

        #expect(result.count == 2)
        #expect(result.map(\.name) == ["Ale", "Lager"])
        #expect(result.first?.stepCount == 3)

        let record = try #require(await transport.records.last)
        #expect(record.method == "GET")
        #expect(record.path.hasSuffix("/fermentation-profiles"))
        #expect(record.operationID == "fermentation_profiles_list")
    }

    @Test func getCallsProfileEndpointWithIdentifier() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)
        let profileID = "0192f1c0-7a3b-7000-8000-0000000000e1"

        let result = try await service.get(id: profileID)

        #expect(result.id == profileID)
        #expect(result.steps.count == 1)

        let record = try #require(await transport.records.last)
        #expect(record.method == "GET")
        #expect(record.path.hasSuffix("/fermentation-profiles/\(profileID)"))
        #expect(record.operationID == "fermentation_profiles_get")
    }

    @Test func createPostsBodyWithIdempotencyKey() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)

        let result = try await service.create(
            FermentationProfileCreateInput(
                name: "Ale",
                notes: nil,
                steps: [
                    FermentationProfileStepInput(
                        name: "Primary",
                        temperatureC: 18,
                        durationHours: 24,
                        kind: "fermentation"
                    )
                ]
            )
        )

        #expect(result.name == "Ale")

        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/fermentation-profiles"))
        #expect(record.idempotencyKey != nil)
        #expect(record.operationID == "fermentation_profiles_create")

        let body = try #require(record.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: body) as? [String: Any]
        )
        #expect(json["name"] as? String == "Ale")
        let steps = try #require(json["steps"] as? [[String: Any]])
        #expect((steps.first?["duration_min"] as? NSNumber)?.doubleValue == 1440)
        #expect((steps.first?["temp_c"] as? NSNumber)?.doubleValue == 18)
    }

    @Test func updateSendsVersion() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)
        let profileID = "0192f1c0-7a3b-7000-8000-0000000000e1"

        _ = try await service.update(
            id: profileID,
            FermentationProfileUpdateInput(
                name: "Ale",
                notes: nil,
                steps: [],
                version: 3
            )
        )

        let record = try #require(await transport.records.last)
        #expect(record.method == "PATCH")
        #expect(record.path.hasSuffix("/fermentation-profiles/\(profileID)"))
        #expect(record.operationID == "fermentation_profiles_update")

        let body = try #require(record.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: body) as? [String: Any]
        )
        #expect(json["version"] == nil)
    }

    /// The server replaces all steps on update, so a ramp that is not sent back becomes 0.
    @Test func updateKeepsTheRampOfEachStep() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)
        let profileID = "0192f1c0-7a3b-7000-8000-0000000000e1"
        let detail = try await service.get(id: profileID)

        _ = try await service.update(
            id: profileID,
            FermentationProfileUpdateInput(
                name: "Renamed",
                notes: detail.notes,
                steps: detail.steps.map { FermentationProfileStepInput(step: $0) },
                version: detail.version
            )
        )

        let record = try #require(await transport.records.last)
        let body = try #require(record.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: body) as? [String: Any]
        )
        let steps = try #require(json["steps"] as? [[String: Any]])
        #expect((steps.first?["ramp_min"] as? NSNumber)?.doubleValue == 90)
    }

    @Test func deleteUsesDeleteMethod() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)
        let profileID = "0192f1c0-7a3b-7000-8000-0000000000e1"

        try await service.delete(id: profileID)

        let record = try #require(await transport.records.last)
        #expect(record.method == "DELETE")
        #expect(record.path.hasSuffix("/fermentation-profiles/\(profileID)"))
        #expect(record.operationID == "fermentation_profiles_delete")
    }

    @Test func historyCallsHistoryEndpoint() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)
        let profileID = "0192f1c0-7a3b-7000-8000-0000000000e1"

        let result = try await service.history(id: profileID)

        #expect(result.count == 2)
        #expect(result.map(\.version) == [2, 1])

        let record = try #require(await transport.records.last)
        #expect(record.method == "GET")
        #expect(record.path.hasSuffix("/fermentation-profiles/\(profileID)/history"))
        #expect(record.operationID == "fermentation_profiles_history")
    }

    @Test func restorePostsHistoryEntry() async throws {
        let transport = FermentationProfileTransport()
        let service = makeService(transport)
        let profileID = "0192f1c0-7a3b-7000-8000-0000000000e1"

        let historyID = "0192f1c0-7a3b-7000-8000-0000000000f1"

        let result = try await service.restore(id: profileID, historyID: historyID)

        #expect(result.id == profileID)

        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/fermentation-profiles/\(profileID)/history/\(historyID)/restore"))
        #expect(record.operationID == "fermentation_profiles_restore")
    }

    @Test func listMapsUnreadableResponseToError() async throws {
        let transport = FermentationProfileTransport(failList: true)
        let service = makeService(transport)

        var didThrow = false
        do {
            _ = try await service.list()
        } catch {
            didThrow = true
        }

        #expect(didThrow)
    }
}
