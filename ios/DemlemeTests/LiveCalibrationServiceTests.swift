@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor CalibrationTransport: ClientTransport {
    struct Write: Sendable {
        let method: String
        let body: String
        let ifMatch: String?
    }

    private(set) var writes: [Write] = []

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if (request.path ?? "").hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        if request.method == .get {
            return (response, HTTPBody(Self.equipment(efficiency: 72, version: 3)))
        }
        var text = ""
        if let body {
            text = try await String(collecting: body, upTo: 1 << 20)
        }
        writes.append(
            Write(
                method: request.method.rawValue,
                body: text,
                ifMatch: request.headerFields[HTTPField.Name("If-Match")!]
            )
        )
        return (response, HTTPBody(Self.answer))
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":["settings.equipment"],"shares":[]}]}
    """

    private static func equipment(efficiency: Int, version: Int) -> String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-00000000000e","name":"Kettle","efficiency_pct":\(efficiency),
        "version":\(version),"created_at":"2026-11-13T10:00:00Z","updated_at":"2026-11-13T10:00:00Z"}
        """
    }

    private static let answer = """
    {"equipment_id":"0192f1c0-7a3b-7000-8000-00000000000e","current_efficiency_pct":72,"engine_version":"1.0.0",
    "observations":[{"brewhouse_yield_pct":74.1,"source":"engine"}],
    "proposal":{"based_on":3,"efficiency_pct":74,"spread_pct":1.2},"reason":null}
    """
}

struct LiveCalibrationServiceTests {
    private static let observation = CalibrationObservationInput(
        wortVolumeL: 20, wortExtractP: 12.5, maltKg: 4.5, measuredHot: false
    )

    @Test("The brewhouse yield is information: it never changes the profile")
    func manualMeasurementWritesNothing() async throws {
        let transport = CalibrationTransport()
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let service = LiveCalibrationService(
            api: api, workspace: WorkspaceResolver(api: api), observations: [Self.observation]
        )
        let id = "0192f1c0-7a3b-7000-8000-00000000000e"
        let snapshot = try await service.snapshot(equipmentID: id)
        #expect(snapshot.suggestions.isEmpty)
        #expect(snapshot.metrics.first?.id == "brewhouse_yield")
        #expect(snapshot.metrics.first?.currentValue == LiveCalibrationService.percent(74))
        #expect(snapshot.metrics.first?.observations.count == 1)
        let forged = CalibrationSuggestion(
            id: "efficiency", title: DeliveryText(key: "calibration.efficiency", fallback: "Efficiency"),
            summary: "", currentValue: "72 %", suggestedValue: "74 %", effects: []
        )
        await #expect(throws: CalibrationServiceError.self) {
            _ = try await service.apply(suggestion: forged, equipmentID: id)
        }
        let writes = await transport.writes
        #expect(writes.map(\.method) == ["POST"])
        #expect(writes.first?.body.contains("\"wort_volume_l\"") == true)
    }

    @Test("A form row needs three numbers above zero; a decimal comma is accepted")
    func rowInput() {
        var row = CalibrationObservationDraft()
        #expect(row.isBlank)
        row.volume = "20"
        row.extract = "12,5"
        #expect(row.input == nil)
        row.malt = "4.5"
        #expect(row.input == Self.observation)
        row.malt = "0"
        #expect(row.input == nil)
    }

    @Test("Blank rows do not count and a partial row blocks the request")
    @MainActor
    func formObservations() {
        let store = CalibrationEntryStore { [] }
        #expect(store.observations == nil)
        store.rows[0].volume = "20"
        #expect(store.observations == nil)
        store.rows[0].extract = "12.5"
        store.rows[0].malt = "4.5"
        #expect(store.observations == [Self.observation])
    }
}
