@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor DeviationTransport: ClientTransport {
    private(set) var requests: [String] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        requests.append("\(request.method.rawValue) \(path)")
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") { return (response, HTTPBody(sessionJSON)) }
        if path.contains("/deviations") { return (response, HTTPBody(deviationsJSON)) }
        return (response, HTTPBody(batchesJSON))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brew",\
        "region":"us","status":"active","permissions":["batch.plan"],"shares":[]}]}
        """
    }

    private var batchesJSON: String {
        """
        {"items":[{"actual_volume_l":null,"code":"B-0002","completed_at":null,\
        "created_at":"2026-11-20T10:00:00Z","deleted_at":null,"engine_version":"1.0.0",\
        "equipment_id":null,"id":"0192f1c0-7a3b-7000-8000-00000000000e","name":"Pale Ale",\
        "notes":null,"planned_date":null,"recipe_id":"0192f1c0-7a3b-7000-8000-00000000000b",\
        "recipe_version_id":"0192f1c0-7a3b-7000-8000-00000000000d","recipe_version_number":1,\
        "stage":"planned","started_at":null,"target_volume_l":20.0,\
        "updated_at":"2026-11-20T10:00:00Z","version":1}],"next_cursor":null}
        """
    }

    private var deviationsJSON: String {
        """
        {"items":[{"id":"0192f1c0-7a3b-7000-8000-000000000001","kind":"ingredient_amount",\
        "line_ref":null,"planned":5.0,"actual":5.4,"percent":8.0,"status":"open","note":null,\
        "opened_at":"2026-11-28T12:00:00.25Z","resolved_at":null,"resolved_by":null}]}
        """
    }
}

@MainActor
struct ProductScreenDeviationTests {
    @Test func storeShowsLoadingThenEmpty() async {
        let store = ProductScreenStore<[QualityDeviation]>()
        await store.run { [store] in
            await MainActor.run { #expect(store.phase == .loading) }
            return []
        }
        #expect(store.phase == .ready([]))
    }

    @Test func storeShowsErrorAndUnavailable() async {
        let store = ProductScreenStore<[QualityDeviation]>()
        await store.run { throw APIError.unexpected(status: 500) }
        #expect(store.phase == .failed(requestID: nil))

        store.markUnavailable()
        #expect(store.phase == .unavailable)
    }

    @Test func liveServiceOnlyReadsBatchesAndDeviations() async throws {
        let transport = DeviationTransport()
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        let service = LiveQualityDeviationService(api: api, workspace: WorkspaceResolver(api: api))

        let batches = try await service.batches()
        let batch = try #require(batches.first)
        let deviations = try await service.deviations(batchID: batch.id)

        #expect(batch.code == "B-0002")
        #expect(deviations.first?.actual == 5.4)
        let requests = await transport.requests
        #expect(requests.allSatisfy { $0.hasPrefix("GET ") })
    }

    @Test func detailRowsSkipMissingValues() {
        let deviation = QualityDeviation(
            id: "d1",
            kind: "gravity_miss",
            lineRef: nil,
            planned: 1.052,
            actual: nil,
            percent: nil,
            status: "open",
            note: nil,
            openedAt: Date(timeIntervalSince1970: 0),
            resolvedAt: nil
        )

        let rows = QualityDeviationDisplay.rows(deviation, locale: .en)

        #expect(rows.count == 3)
        #expect(rows.first?.value == "Open")
    }
}
