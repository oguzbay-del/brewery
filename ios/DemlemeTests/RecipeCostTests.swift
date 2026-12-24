@testable import Demleme
import Testing

private let versionID = "0192f1c0-7a3b-7000-8000-000000000301"
private let answer = """
{"cost_per_l":"1.841","currency":"USD","estimated":true,"volume_l":23,"lines":[],\
"unpriced":[{"line_id":"0192f1c0-7a3b-7000-8000-000000000302","kind":"misc","name":"Irish moss",\
"reason":"no_price"}]}
"""

struct RecipeCostTests {
    private func makeService(_ transport: DailyTransport) -> LiveRecipeCostService {
        let services = DailyTransport.services(transport)
        return LiveRecipeCostService(api: services.api, workspace: services.workspace)
    }

    @Test func readsTheCostOfTheVersion() async {
        let transport = DailyTransport(["recipe_version_cost": (200, answer)])
        let state = await RecipeCostState.load(versionID: versionID, service: makeService(transport))

        #expect(state == .ready(RecipeCostValue(perLitre: "1.841", currency: "USD", estimated: true, unpriced: 1)))
        let sent = await transport.requests("recipe_version_cost")
        let path = "/v1/workspaces/\(DailyTransport.workspaceID)/recipe-versions/\(versionID)/cost"
        #expect(sent.first?.path == path)
    }

    @Test func aForbiddenAnswerHidesTheLine() async {
        let transport = DailyTransport(["recipe_version_cost": (403, #"{"code":"forbidden","status":403}"#)])
        let state = await RecipeCostState.load(versionID: versionID, service: makeService(transport))
        #expect(state == .denied)
    }

    @Test func showsTheAmountPerLitreAsEstimated() {
        let value = RecipeCostValue(perLitre: "1.841", currency: "USD", estimated: true, unpriced: 2)
        #expect(RecipeCostState.line(value, locale: .en) == "Cost · $1.84 / L estimated")
        #expect(RecipeCostState.note(value, locale: .en) == "2 ingredients have no price")
    }

    @Test func showsNoPrices() {
        let value = RecipeCostValue(perLitre: nil, currency: nil, estimated: false, unpriced: 0)
        #expect(RecipeCostState.line(value, locale: .tr) == "Maliyet · Fiyat yok")
        #expect(RecipeCostState.note(value) == nil)
    }

    @Test func needsCostViewForTheLine() {
        let member = WorkspaceContext(id: "w", permissions: ["recipe.edit"], mode: "home")
        let owner = WorkspaceContext(id: "w", permissions: ["recipe.edit", "cost.view"], mode: "home")
        #expect(!RecipeEditorAccess.from(member).canViewCost)
        #expect(RecipeEditorAccess.from(owner).canViewCost)
    }
}
