@testable import Demleme
import Foundation
import HTTPTypes
import Testing

@MainActor
struct BlankRecipeStoreTests {
    private static let recipe = """
    {"id":"0192f1c0-7a3b-7000-8000-000000000002","name":"Pale ale","is_locked":false,"tag_ids":[],\
    "is_favorite":false,"created_at":"2026-12-23T10:00:00Z","updated_at":"2026-12-23T10:00:00Z","version":1}
    """

    private func store(_ transport: DailyTransport) -> BlankRecipeStore {
        let services = DailyTransport.services(transport)
        return BlankRecipeStore(
            service: LiveBlankRecipeService(api: services.api, workspace: services.workspace)
        )
    }

    private func filled() -> BlankRecipeDraft {
        var draft = BlankRecipeDraft()
        draft.kind = "all_grain"
        draft.batchVolume = "23"
        draft.efficiency = "72,5"
        draft.originalGravity = "1.052"
        draft.name = "  Pale ale "
        return draft
    }

    @Test("The form checks kind, targets, profile values and name")
    func inputChecks() {
        var draft = BlankRecipeDraft()
        #expect(draft.problem() == .kindRequired)
        draft = filled()
        #expect(draft.problem() == nil)
        draft.originalGravity = "0"
        #expect(draft.problem() == .targetInvalid)
        draft = filled()
        draft.efficiency = "101"
        #expect(draft.problem() == .efficiencyRange)
        draft.equipmentID = "e1"
        #expect(draft.problem() == nil)
        draft.name = " "
        #expect(draft.problem() == .nameRequired)
    }

    @Test("A create sends the typed values once")
    func create() async throws {
        let transport = DailyTransport(["recipe_create": (201, Self.recipe)])
        let model = store(transport)
        model.draft = filled()

        await model.create()
        await model.create()

        #expect(model.createdRecipeID == "0192f1c0-7a3b-7000-8000-000000000002")
        let requests = await transport.requests("recipe_create")
        #expect(requests.count == 1)
        let body = try #require(requests.first?.body)
        #expect(body.contains("\"Pale ale\""))
        #expect(body.contains("\"efficiency_pct\":72.5"))
        #expect(!body.contains("equipment_id"))
    }

    @Test("A retry uses the same Idempotency-Key")
    func retryKeepsKey() async throws {
        let transport = DailyTransport()
        let model = store(transport)
        model.draft = filled()

        await model.create()
        #expect(model.createFailed)
        await transport.answer("recipe_create", status: 201, json: Self.recipe)
        await model.create()

        let name = try #require(HTTPField.Name("Idempotency-Key"))
        let keys = await transport.requests("recipe_create").map { $0.headers[name] }
        #expect(keys.count == 2)
        #expect(keys.first == keys.last)
        #expect(model.createdRecipeID != nil)
    }

    @Test("The options load from the three lists")
    func options() async {
        let transport = DailyTransport([
            "equipment_list": (200, #"{"items":[{"id":"e1","name":"Kettle"}]}"#),
            "style_guide_list": (200, #"{"items":[{"id":"g1","name":"BJCP"}]}"#),
            "style_list": (200, #"{"items":[{"id":"s1","name":"IPA","guide_id":"g1"}]}"#),
        ])
        let model = store(transport)

        await model.loadOptions()

        guard case let .ready(options) = model.load else {
            Issue.record("not ready")
            return
        }
        #expect(options.equipment.map(\.name) == ["Kettle"])
        #expect(options.styles(of: "g1").map(\.name) == ["IPA"])
    }
}
