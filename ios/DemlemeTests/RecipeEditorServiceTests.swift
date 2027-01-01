@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers the session, the version writes and the calculation. Records the requests.
private final class RecipeTransport: ClientTransport, @unchecked Sendable {
    struct Sent {
        let operationID: String
        let headers: HTTPFields
        let body: [String: Any]
    }

    var sent: [Sent] = []

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var object: [String: Any] = [:]
        if let body {
            let data = try await Data(collecting: body, upTo: 1 << 20)
            object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        }
        sent.append(Sent(operationID: operationID, headers: request.headerFields, body: object))
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let json: String
        switch operationID {
        case "me_session_get":
            json = Self.session
        case "recipe_version_calculate":
            json = """
            {"og_sg":1.052,"fg_sg":1.011,"ibu":38.2,"color_srm":7.1,"abv_pct":5.4,"source":"engine",\
            "fermentable_shares":[{"line_id":"f1","share_pct":85.7}]}
            """
        case "recipe_version_publish":
            response.headerFields[.eTag] = "\"3\""
            json = Self.version(status: "approved", version: 3)
        default:
            response.headerFields[.eTag] = "\"2\""
            json = Self.version(status: "draft", version: 2)
        }
        return (response, HTTPBody(json))
    }

    static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"Brewery",\
    "region":"us","status":"active","permissions":["recipe.edit"],"shares":[],"landing_screen":null}]}
    """

    static func version(status: String, version: Int, calcSummary: String = "null") -> String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000v1","recipe_id":"r1","number":1,"status":"\(status)",\
        "kind":"all_grain","batch_volume_l":23.0,"efficiency_pct":72.0,"version":\(version),\
        "calc_summary":\(calcSummary),\
        "fermentables":[{"id":"f1","name":"Pale Ale malt","amount_kg":4.5,"color_srm":3.0,"yield_pct":80.0,\
        "usage":"mash","ingredient_id":"i1"}],\
        "hops":[{"id":"h1","name":"Citra","amount_kg":0.02,"alpha_pct":12.0,"time_min":60.0,"usage":"boil"}],\
        "yeasts":[],"miscs":[],"water_additions":[]}
        """
    }
}

struct RecipeEditorServiceTests {
    private static let serverURL = URL(string: "https://api.example.test")!

    private func service(_ transport: RecipeTransport) -> LiveRecipeEditorService {
        let api = APIClient(serverURL: Self.serverURL, transport: transport)
        return LiveRecipeEditorService(api: api, workspace: WorkspaceResolver(api: api))
    }

    @Test("The version JSON gives the lines, the status and the ETag")
    func decodeVersion() throws {
        let data = Data(RecipeTransport.version(status: "draft", version: 4).utf8)
        let document = try RecipeVersionDocument.decode(data, etag: nil)
        #expect(document.isDraft)
        #expect(document.etag == "\"4\"")
        #expect(document.lines[.fermentables]?.first?.amount == 4.5)
        #expect(document.lines[.hops]?.first?.timeMin == 60)
        #expect(document.storedFigures.isEmpty)
    }

    @Test("A summary with fermentable_shares gives the shares by line id")
    func decodeFermentableShares() throws {
        let summary = #"{"fermentable_shares":[{"line_id":"f1","share_pct":85.7},{"line_id":"f2","share_pct":14.3}]}"#
        let data = Data(RecipeTransport.version(status: "approved", version: 4, calcSummary: summary).utf8)
        let document = try RecipeVersionDocument.decode(data, etag: nil)
        #expect(document.fermentableShares["f1"] == 85.7)
        #expect(document.fermentableShares["f2"] == 14.3)
    }

    @Test("A summary without fermentable_shares gives no shares")
    func decodeWithoutFermentableShares() throws {
        let data = Data(RecipeTransport.version(status: "draft", version: 4).utf8)
        let document = try RecipeVersionDocument.decode(data, etag: nil)
        #expect(document.fermentableShares.isEmpty)
    }

    @Test("Save sends a merge patch with If-Match and keeps the server fields of a line")
    func saveSendsLines() async throws {
        let transport = RecipeTransport()
        let service = service(transport)
        let document = try RecipeVersionDocument.decode(
            Data(RecipeTransport.version(status: "draft", version: 1).utf8),
            etag: "\"1\""
        )
        var lines = document.lines
        lines[.fermentables]?[0].amount = 5
        lines[.yeasts] = [RecipeLine.new(name: "US-05", ingredientID: "y1", amount: nil, timeMin: nil)]
        let saved = try await service.save(versionID: document.id, etag: document.etag, lines: lines)
        #expect(saved.etag == "\"2\"")

        let write = try #require(transport.sent.first(where: { $0.operationID == "recipe_version_update" }))
        #expect(write.headers[HTTPField.Name("If-Match")!] == "\"1\"")
        #expect(write.headers[.contentType]?.hasPrefix("application/merge-patch+json") == true)
        let fermentable = try #require((write.body["fermentables"] as? [[String: Any]])?.first)
        #expect(fermentable["id"] as? String == "f1")
        #expect(fermentable["amount_kg"] as? Double == 5)
        #expect(fermentable["color_srm"] as? Double == 3)
        #expect(fermentable["yield_pct"] as? Double == 80)
        #expect(fermentable["usage"] as? String == "mash")
        let hop = try #require((write.body["hops"] as? [[String: Any]])?.first)
        #expect(hop["alpha_pct"] as? Double == 12)
        let yeast = try #require((write.body["yeasts"] as? [[String: Any]])?.first)
        #expect(yeast["ingredient_id"] as? String == "y1")
        #expect(yeast["id"] == nil)
        #expect(write.body["water_additions"] == nil)
    }

    @Test("Publish sends If-Match, an Idempotency-Key and the note")
    func publishSendsHeaders() async throws {
        let transport = RecipeTransport()
        let published = try await service(transport).publish(versionID: "v1", etag: "\"2\"", changeNote: "Ready")
        #expect(published.status == "approved")
        let write = try #require(transport.sent.first(where: { $0.operationID == "recipe_version_publish" }))
        #expect(write.headers[HTTPField.Name("If-Match")!] == "\"2\"")
        #expect(write.headers[HTTPField.Name("Idempotency-Key")!]?.isEmpty == false)
        #expect(write.body["change_note"] as? String == "Ready")
    }

    @Test("Calculate reads the server figures in the editor order")
    func calculateReadsFigures() async throws {
        let figures = try await service(RecipeTransport()).calculate(versionID: "v1").figures
        #expect(figures.map(\.id) == ["og_sg", "fg_sg", "ibu", "color_srm", "abv_pct"])
        #expect(figures.first?.value == 1.052)
    }

    @Test("Calculate summary reads the fermentable shares")
    func calculateReadsShares() async throws {
        let summary = try await service(RecipeTransport()).calculate(versionID: "v1")
        #expect(summary.fermentableShares["f1"] == 85.7)
        #expect(summary.figures.map(\.id) == ["og_sg", "fg_sg", "ibu", "color_srm", "abv_pct"])
    }

    @Test("A share has one decimal and the percent sign of the locale")
    func shareText() {
        #expect(RecipeEditorText.share(85.7, locale: .en) == "85.7%")
        #expect(RecipeEditorText.share(100, locale: .en) == "100.0%")
    }

    @Test("A figure shows the server value with its digits")
    func figureText() {
        let figure = RecipeFigure(id: "og_sg", labelKey: "x", value: 1.0523, fractionDigits: 3)
        #expect(figure.text(locale: .en) == "1.052")
    }

    @Test("Typed numbers use the device format")
    func numberInput() {
        #expect(RecipeNumberInput.parse("4,5", locale: Locale(identifier: "tr_TR")) == 4.5)
        #expect(RecipeNumberInput.parse("4.5", locale: Locale(identifier: "en_US")) == 4.5)
        #expect(RecipeNumberInput.parse("  ") == nil)
        #expect(RecipeNumberInput.parse("abc", locale: Locale(identifier: "en_US")) == nil)
    }
}
