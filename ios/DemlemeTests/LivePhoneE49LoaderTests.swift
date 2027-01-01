@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor VesselTransport: ClientTransport {
    private(set) var operations: [String] = []

    func send(
        _: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if operationID == "me_session_get" { return (response, HTTPBody(Self.session)) }
        operations.append(operationID)
        switch operationID {
        case "vessels_history": return (response, HTTPBody(Self.history))
        case "vessels_list": return (response, HTTPBody("{\"items\":[\(Self.tank)],\"next_cursor\":null}"))
        default: return (response, HTTPBody(Self.tank))
        }
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brew",\
    "region":"us","status":"active","permissions":["batch.plan"],"shares":[],"landing_screen":null}]}
    """

    private static let tank = """
    {"id":"0192f1c0-7a3b-7000-8000-000000000001","name":"FV 1","code":"FV1","kind":"fermenter",\
    "cleaning_status":"clean","capacity_l":500.0,"max_pressure_bar":null,"notes":null,\
    "created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z","deleted_at":null,"version":2}
    """

    private static let history = """
    {"items":[{"id":"0192f1c0-7a3b-7000-8000-000000000002","record_version":1,\
    "created_at":"2026-11-21T10:00:00.5Z","created_by":null,\
    "previous_value":{"cleaning_status":"dirty"}}],"next_cursor":null}
    """
}

struct LivePhoneE49LoaderTests {
    @Test("The loader reads the vessel and its history and maps them")
    func mapsVesselAndHistory() async throws {
        let transport = VesselTransport()
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        let loader = LivePhoneE49Loader(api: api, workspace: WorkspaceResolver(api: api))

        let tanks = try await loader.tanks()
        let tank = try #require(tanks.first)
        let presentation = try await loader.presentation(id: tank.id, locale: .en)

        #expect(presentation.title == "FV 1")
        #expect(presentation.fields.map(\.value).contains("500 L"))
        #expect(presentation.batches.map(\.id) == ["0192f1c0-7a3b-7000-8000-000000000002"])
        #expect(presentation.batches.first?.title == TankDisplay.field("cleaning_status", locale: .en))
        #expect(presentation.batches.first?.subtitle.hasPrefix(TankDisplay.text(.history, locale: .en)) == true)
        let operations = await transport.operations
        #expect(operations == ["vessels_list", "vessels_get", "vessels_history"])
    }

    @Test("A vessel without history shows the empty text")
    func emptyHistory() {
        let tank = TankSummary(
            id: "v1",
            name: nil,
            code: "FV2",
            kind: nil,
            cleaningStatus: nil,
            capacityL: nil,
            maxPressureBar: nil,
            notes: nil
        )
        let presentation = LivePhoneE49Loader.presentation(TankDetail(tank: tank, history: []), locale: .en)

        #expect(presentation.title == "FV2")
        #expect(presentation.batches.isEmpty)
        #expect(presentation.emptyBatchesMessage == TankDisplay.text(.noHistory, locale: .en))
    }
}
