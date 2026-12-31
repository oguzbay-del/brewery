@testable import Demleme
import Foundation
import HTTPTypes
import Testing

struct TankPlanTests {
    private static let plan = """
    {"from":"2026-12-24","days":28,"today":"2026-12-31",\
    "vessels":[{"vessel_id":"v-1","name":"FV-1","kind":"fermenter","capacity_l":500}],\
    "entries":[\
    {"occupancy_id":"o-2","vessel_id":"v-1","batch_id":"b-2","batch_name":"IPA","stage":"planned",\
    "start_date":"2027-01-05","end_date":"2027-01-19","end_known":true,"planned":true,"open":false},\
    {"occupancy_id":"o-1","vessel_id":"v-1","batch_id":"b-1","batch_name":"Pale","stage":"fermenting",\
    "start_date":"2026-12-26","end_date":"2027-01-01","end_known":false,"planned":false,"open":true,"volume_l":420}],\
    "cleanings":[],"conflicts":[{"occupancy_ids":["o-2","o-9"],"vessel_id":"v-1",\
    "start_date":"2027-01-05","end_date":"2027-01-06"}],\
    "summary":{"vessel_count":1,"occupied_count":1,"occupied_volume_l":420,"capacity_l":500,\
    "fill_percent":84,"free_soon":[]}}
    """

    private func service(_ transport: QueuedTransport) -> LiveTankPlanService {
        LiveTankPlanService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
    }

    @Test("The plan shows the entries of a tank by day, with the conflicts of the server")
    func load() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: Self.plan)])
        let plan = try await service(transport).plan(from: "2026-12-24", days: 28)

        let vessel = try #require(plan.vessels.first)
        let entries = plan.entries(of: vessel)
        #expect(entries.map(\.id) == ["o-1", "o-2"])
        #expect(entries.map { plan.isInConflict($0) } == [false, true])
        #expect(plan.summary.fillPercent == 84)
        let path = try #require(await transport.requests.last?.path)
        #expect(path.hasPrefix("/v1/workspaces/ws-1/tank-plan?"))
        #expect(path.contains("from=2026-12-24"))
        #expect(path.contains("days=28"))
    }

    @Test("A shift of the range is a calendar step")
    func shift() {
        #expect(TankPlanRange.shifted("2026-12-24", byDays: 28) == "2027-01-21")
        #expect(TankPlanRange.shifted("2027-01-21", byDays: -28) == "2026-12-24")
        #expect(TankPlanRange.shifted("not a day", byDays: 1) == nil)
    }

    @Test("A plan sends the days and a key; the volume is optional")
    func place() async throws {
        let created = """
        {"occupancy_id":"o-3","vessel_id":"v-1","batch_id":"b-1","starts_on":"2026-12-31","ends_on":"2027-01-14"}
        """
        let transport = QueuedTransport([QueuedTransport.session(), .init(status: 201, body: created)])
        var draft = TankPlanDraft(today: "2026-12-31")
        #expect(!draft.canSave)
        draft.vesselID = "v-1"
        draft.batchID = "b-1"
        #expect(draft.canSave)
        draft.volumeText = "x"
        #expect(!draft.canSave)
        draft.volumeText = ""
        // The answer of the fixture is short, so only the request is checked.
        try? await service(transport).place(draft)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "POST")
        #expect(sent.path == "/v1/workspaces/ws-1/vessels/v-1/planned-placements")
        #expect(sent.idempotencyKey != nil)
        let body = try sent.json()
        #expect(body["batch_id"] as? String == "b-1")
        #expect(body["starts_on"] as? String == "2026-12-31")
        #expect(body["ends_on"] as? String == "2027-01-14")
        #expect(body["volume_l"] == nil)
    }

    @Test("A known field issue has its own text")
    func texts() {
        let refused = TankWriteFailure(status: 422, codes: ["in_past", "unknown"], isFinal: true)
        #expect(TankPlanFormView.message(refused, locale: .en) == "The plan is in the past.")
        let failed = TankWriteFailure(status: 500, codes: [], isFinal: false)
        #expect(TankPlanFormView.message(failed, locale: .en) == "The plan was not saved.")
    }
}

struct BatchCostTests {
    private let report = """
    {"from":"2026-01-01","to":"2026-12-31","currency":"USD","cost_per_l":"0.812","total_cost":"812.40",\
    "volume_l":"1000","threshold_pct":"15","truncated":false,"recipes":[{"id":"r-1","name":"Pale"}],\
    "batches":[{"batch_id":"b-1","code":"B-1","name":"Pale","recipe_id":"r-1","recipe_name":"Pale",\
    "date":"2026-05-01","status":"ok","volume_l":500,"packaged":true,"total_cost":"400.00","cost_per_l":"0.800",\
    "baseline_per_l":null,"deviation_pct":"-18.5","outlier":true,"estimated":false},\
    {"batch_id":"b-2","code":"B-2","name":"","recipe_id":"r-1","recipe_name":"Pale","date":"2026-06-01",\
    "status":"no_price","packaged":false,"outlier":false,"estimated":false}]}
    """

    @Test("The report reads the costs as the server sends them")
    func load() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: report)])
        let service = LiveBatchCostService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        let answer = try await service.report(from: "2026-01-01", recipeID: "r-1")

        #expect(answer.costPerL == "0.812")
        #expect(answer.batches.map(\.title) == ["B-1 · Pale", "B-2"])
        #expect(answer.batches.map(\.isCounted) == [true, false])
        let path = try #require(await transport.requests.last?.path)
        #expect(path.hasPrefix("/v1/workspaces/ws-1/batch-costs?"))
        #expect(path.contains("from=2026-01-01"))
        #expect(path.contains("recipe_id=r-1"))
    }

    @Test("The year range uses the server default")
    func ranges() throws {
        let today = try #require(PurchasingFormat.date(from: "2026-12-31"))
        #expect(BatchCostRange.quarter.start(today: today) == "2026-10-01")
        #expect(BatchCostRange.year.start(today: today) == nil)
        #expect(BatchCostRange.all.start(today: today) == "2000-01-01")
    }

    @Test("A deviation has its sign and a missing cost shows a dash")
    func texts() {
        #expect(BatchCostFormat.percent("12.5", locale: .en) == "+12.5 %")
        #expect(BatchCostFormat.percent("-18.5", locale: .en) == "-18.5 %")
        #expect(BatchCostFormat.money(nil, currency: "USD") == "–")
        #expect(BatchCostFormat.money("812.40", currency: "USD") != "–")
    }
}
