@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor TankTransport: ClientTransport {
    private(set) var requests: [String] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if (request.path ?? "").hasPrefix("/v1/me/session") { return (response, HTTPBody(sessionJSON)) }
        requests.append("\(request.method.rawValue) \(operationID)")
        switch operationID {
        case "vessels_history": return (response, HTTPBody(historyJSON))
        case "vessels_list": return (response, HTTPBody("{\"items\":[\(tankJSON)],\"next_cursor\":null}"))
        default: return (response, HTTPBody(tankJSON))
        }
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

    private var tankJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-000000000001","name":"FV 1","code":"FV1","kind":"fermenter",\
        "cleaning_status":"clean","capacity_l":500.0,"max_pressure_bar":null,"notes":null,\
        "created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z","deleted_at":null,"version":2}
        """
    }

    private var historyJSON: String {
        """
        {"items":[{"id":"0192f1c0-7a3b-7000-8000-000000000002","record_version":1,\
        "created_at":"2026-11-21T10:00:00.5Z","created_by":null,\
        "previous_value":{"cleaning_status":"dirty","capacity_l":400}}],"next_cursor":null}
        """
    }
}

struct ProductScreenTankTests {
    @Test func liveServiceMakesOnlyVesselReads() async throws {
        let transport = TankTransport()
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        let service = LiveTankDetailService(api: api, workspace: WorkspaceResolver(api: api))

        let tanks = try await service.tanks()
        let tank = try #require(tanks.first)
        let detail = try await service.detail(id: tank.id)

        #expect(tank.capacityL == 500)
        #expect(tank.cleaningStatus == "clean")
        #expect(detail.history.first?.changedFields == ["capacity_l", "cleaning_status"])
        let requests = await transport.requests
        #expect(requests == ["GET vessels_list", "GET vessels_get", "GET vessels_history"])
    }

    @Test func rowsShowServerValuesAndSkipMissingValues() {
        let tank = TankSummary(
            id: "v1",
            name: "FV 1",
            code: nil,
            kind: "fermenter",
            cleaningStatus: nil,
            capacityL: 500,
            maxPressureBar: nil,
            notes: nil
        )

        let rows = TankDisplay.rows(tank, locale: .en)

        #expect(rows.map(\.value) == ["Fermenter", "500 L"])
    }
}
