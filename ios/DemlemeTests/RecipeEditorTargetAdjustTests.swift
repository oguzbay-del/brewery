@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers the calls of a draft load, an adjustment and its save. Records the requests.
private final class AdjustTransport: ClientTransport, @unchecked Sendable {
    struct Sent {
        let operationID: String
        let headers: HTTPFields
        let body: [String: Any]
    }

    var sent: [Sent] = []
    var saveStatus = 200
    private var version = 1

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
        if operationID == "recipe_version_update", saveStatus == 412 {
            // Another client saved first: the draft has a new version.
            version += 1
            return problem()
        }
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if operationID == "recipe_version_update" { version += 1 }
        if operationID == "recipe_version_get" || operationID == "recipe_version_update" {
            response.headerFields[.eTag] = "\"\(version)\""
        }
        return (response, HTTPBody(json(for: operationID)))
    }

    private func problem() -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .preconditionFailed)
        response.headerFields[.contentType] = "application/problem+json"
        let json = #"{"type":"/errors/precondition_failed","title":"Precondition failed","status":412,"#
            + #""code":"precondition_failed"}"#
        return (response, HTTPBody(json))
    }

    private func json(for operationID: String) -> String {
        switch operationID {
        case "me_session_get":
            Self.session
        case "recipe_get":
            Self.recipe
        case "recipe_version_calculate":
            #"{"og_sg":1.052}"#
        case "recipe_version_adjust":
            Self.adjustment
        default:
            Self.draft(version: version)
        }
    }

    static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"Brewery",\
    "region":"us","status":"active","permissions":["recipe.edit"],"shares":[],"landing_screen":null}]}
    """

    static let recipe = """
    {"id":"0192f1c0-7a3b-7000-8000-00000000000d","name":"Pale","is_locked":false,"tag_ids":[],\
    "is_favorite":false,"created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z","version":1,\
    "draft_version_id":"0192f1c0-7a3b-7000-8000-00000000000e","approved_version_id":null}
    """

    static let adjustment = """
    {"target":"og","value":1.055,"status":"adjusted","reached":true,"color_min_srm":null,"color_max_srm":null,\
    "fermentables":[{"id":"f1","amount_kg":5.0}],"hops":[{"id":"h1","amount_kg":0.025}],\
    "summary":{"og_sg":1.055}}
    """

    static func draft(version: Int) -> String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-00000000000e","recipe_id":"r1","number":1,"status":"draft",\
        "kind":"all_grain","batch_volume_l":23.0,"efficiency_pct":72.0,"version":\(version),"calc_summary":null,\
        "fermentables":[{"id":"f1","name":"Pale Ale malt","amount_kg":4.5,"color_srm":3.0}],\
        "hops":[{"id":"h1","name":"Citra","amount_kg":0.02,"time_min":60.0}],\
        "yeasts":[],"miscs":[],"water_additions":[]}
        """
    }
}

@MainActor
struct RecipeEditorTargetAdjustTests {
    private func loadedStore(_ transport: AdjustTransport) async throws -> RecipeEditorStore {
        let url = try #require(URL(string: "https://api.example.test"))
        let api = APIClient(serverURL: url, transport: transport)
        let service = LiveRecipeEditorService(api: api, workspace: WorkspaceResolver(api: api))
        let store = RecipeEditorStore(service: service, recipeID: "r1", allowsEditing: true)
        await store.load()
        return store
    }

    @Test("A preview sends the target and the value and saves nothing")
    func previewRequest() async throws {
        let transport = AdjustTransport()
        let store = try await loadedStore(transport)
        let preview = try await store.previewAdjustment(target: .og, value: 1.055)
        #expect(preview?.fermentableAmounts == [5.0])
        #expect(preview?.figures.map(\.id) == ["og_sg"])
        let sent = try #require(transport.sent.first(where: { $0.operationID == "recipe_version_adjust" }))
        #expect(sent.body["target"] as? String == "og")
        #expect(sent.body["value"] as? Double == 1.055)
        #expect(!transport.sent.contains { $0.operationID == "recipe_version_update" })
    }

    @Test("Save sends the raw If-Match and reads the draft again")
    func saveAndReload() async throws {
        let transport = AdjustTransport()
        let store = try await loadedStore(transport)
        let proposal = try await store.previewAdjustment(target: .og, value: 1.055)
        let preview = try #require(proposal)
        let outcome = await store.saveAdjustment(preview)
        #expect(outcome == .saved)

        let index = try #require(transport.sent.firstIndex { $0.operationID == "recipe_version_update" })
        let write = transport.sent[index]
        #expect(write.headers[HTTPField.Name("If-Match")!] == "\"1\"")
        let fermentable = try #require((write.body["fermentables"] as? [[String: Any]])?.first)
        #expect(fermentable["amount_kg"] as? Double == 5)
        #expect(fermentable["color_srm"] as? Double == 3)
        #expect(transport.sent[(index + 1)...].contains { $0.operationID == "recipe_version_get" })
        #expect(store.document?.etag == "\"2\"")
        #expect(!store.hasChanges)
    }

    @Test("A 412 reads the new draft and keeps no proposal")
    func conflict() async throws {
        let transport = AdjustTransport()
        let store = try await loadedStore(transport)
        let proposal = try await store.previewAdjustment(target: .og, value: 1.055)
        let preview = try #require(proposal)
        transport.saveStatus = 412
        let outcome = await store.saveAdjustment(preview)
        #expect(outcome == .conflict)
        #expect(store.writeState == .idle)
        #expect(store.document?.etag == "\"2\"")
        #expect(store.lines(in: .fermentables).first?.amount == 4.5)
    }

    @Test("Local changes block the adjustment")
    func blockedByChanges() async throws {
        let transport = AdjustTransport()
        let store = try await loadedStore(transport)
        store.remove(lineID: "h1", from: .hops)
        #expect(!store.canAdjust)
        let preview = try await store.previewAdjustment(target: .ibu, value: 30)
        #expect(preview == nil)
    }
}
