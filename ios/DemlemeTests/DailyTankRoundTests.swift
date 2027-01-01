@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor TourTransport: ClientTransport {
    private(set) var tourPaths: [String] = []
    private let status: Int

    init(status: Int = 200) {
        self.status = status
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if (request.path ?? "").hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        tourPaths.append(request.path ?? "")
        if status != 200 {
            response.status = .init(code: status)
            response.headerFields[.contentType] = "application/problem+json"
            return (response, HTTPBody(#"{"code":"forbidden","status":403,"request_id":"req-1"}"#))
        }
        return (response, HTTPBody(Self.tour))
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":["recipe.view"],"shares":[]}]}
    """

    private static let tour = """
    {"date":"2027-01-10","items":[
    {"vessel_id":"v-1","vessel_name":"FV-1","batch_name":"Pale ale","status":"fermenting","days_in_vessel":4,
    "last_measurement":{"at":"2027-01-10T07:30:00.5Z","kind":"sg","unit":"SG","value":1.02},
    "next_task":{"kind":"ferment","name":"Dry hop","planned_end_at":"2027-01-12T08:00:00Z","step_id":"s-1"},
    "alerts":[{"code":"stale_measurement","severity":"warning"}]},
    {"vessel_id":"v-2","vessel_name":"FV-2","status":"empty","alerts":[],"last_measurement":null,"next_task":null}]}
    """
}

@MainActor
struct DailyTankRoundTests {
    private func makeStore(_ transport: TourTransport) -> DailyTankRoundStore {
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        return DailyTankRoundStore(
            service: LiveDailyTankRoundService(api: api, workspace: WorkspaceResolver(api: api))
        )
    }

    @Test("The tour shows the server rows and sends the tour date")
    func loadsRows() async {
        let transport = TourTransport()
        let store = makeStore(transport)
        await store.load(now: Date(timeIntervalSince1970: 0))
        guard case let .ready(rows) = store.phase else {
            Issue.record("The tour must be ready.")
            return
        }
        #expect(rows.map(\.vesselName) == ["FV-1", "FV-2"])
        #expect(rows[0].lastMeasurement?.value == 1.02)
        #expect(rows[0].nextTask?.name == "Dry hop")
        #expect(rows[1].lastMeasurement == nil)
        let paths = await transport.tourPaths
        #expect(paths.first?.contains("tank-tour?date=19") == true)
    }

    @Test("A 403 gives the permission state")
    func forbidden() async {
        let store = makeStore(TourTransport(status: 403))
        await store.load()
        #expect(store.phase == .failed(.forbidden))
    }

    @Test("A loaded round has a PDF file that is removed on discard")
    func printFile() async throws {
        let transport = TourTransport()
        let store = makeStore(transport)

        await store.load(now: Date(timeIntervalSince1970: 0))

        let file = try #require(store.printFile)
        #expect(file.url.pathExtension == "pdf")
        #expect(try Data(contentsOf: file.url).starts(with: Data("%PDF".utf8)))
        // The page is made from the rows of the one tour read.
        #expect(await transport.tourPaths.count == 1)
        store.discardPrintFile()
        #expect(store.printFile == nil)
        #expect(!FileManager.default.fileExists(atPath: file.url.path))
    }

    @Test("A refused or failed round has no file", arguments: [403, 500])
    func noPrintFile(status: Int) async {
        let store = makeStore(TourTransport(status: status))
        await store.load()
        #expect(store.printFile == nil)
    }

    @Test("The page has the server values", arguments: KatalogLocale.allCases)
    func pageText(locale: KatalogLocale) throws {
        let row = TankRoundRow(
            vesselId: "v-1",
            vesselName: "FV-1",
            status: "fermenting",
            alerts: [.init(code: "stale_measurement", severity: "warning")],
            batchName: "Pale ale",
            daysInVessel: 4,
            lastMeasurement: .init(value: 1.02, unit: "SG", at: Date(timeIntervalSince1970: 0)),
            nextTask: nil
        )

        let block = TankRoundPrint.block(row, locale: locale)

        #expect(block.first?.hasPrefix("FV-1 · ") == true)
        #expect(block.contains("Pale ale"))
        #expect(block.contains { $0.contains(UiText.number(1.02, locale: locale) + " SG") })
        #expect(block.last == "! " + TankRoundText.alert("stale_measurement", locale: locale))
        #expect(UiText.text("tank_round.print", locale: locale) != "tank_round.print")
    }

    @Test("The tour date uses the given time zone")
    func tourDate() throws {
        let zone = try #require(TimeZone(identifier: "UTC"))
        #expect(DailyTankRoundStore.tourDate(Date(timeIntervalSince1970: 0), timeZone: zone) == "1970-01-01")
    }

    @Test("Known codes have a text in both languages", arguments: KatalogLocale.allCases)
    func codeTexts(locale: KatalogLocale) {
        for code in ["stale_measurement", "temperature_out_of_range", "overdue_task"] {
            #expect(TankRoundText.alert(code, locale: locale) != code)
        }
        #expect(TankRoundText.status("empty", locale: locale) != "empty")
        #expect(TankRoundText.status("fermenting", locale: locale) != "fermenting")
    }
}
