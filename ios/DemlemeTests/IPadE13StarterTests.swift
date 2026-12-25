@testable import Demleme
import Foundation
import HTTPTypes
import Testing

private let yeastPage = """
{"items":[
 {"id":"y1","name":"California Ale","manufacturer":"White Labs","kind":"yeast",
  "source":"library","detail":{},"version":1,
  "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z"}
],"next_cursor":null}
"""

private let yeastFields = """
"kind":"yeast","source":"library","detail":{},"version":1,
"created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z"
"""

private let starterPlan = """
{"required_cells_billion":223,"viability_pct":71,"total_dme_g":150,"warnings":["target_not_reached"],
 "steps":[{"volume_l":1.5,"dme_g":150,"expected_cells_billion":210}]}
"""

private let starterRequest = IPadE13StarterRequest(
    yeastID: "y1",
    packs: 1,
    packagedOn: "2026-08-01",
    method: .stir_plate,
    volumeL: 20,
    ogSG: 1.05,
    targetCellsBillion: 223
)

struct IPadE13StarterTests {
    private func service(_ transport: QueuedTransport) -> LiveIPadE13StarterService {
        LiveIPadE13StarterService(api: transport.api)
    }

    @Test func yeastsReadTheYeastKindOfTheLibrary() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: yeastPage)])
        let yeasts = try await service(transport).yeasts(query: "")

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "GET")
        #expect(sent.path.hasPrefix("/v1/workspaces/ws-1/ingredients?"))
        #expect(sent.path.contains("kind=yeast"))
        #expect(yeasts.map(\.label) == ["California Ale · White Labs"])
    }

    @Test func calculateSendsTheTypedValues() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: starterPlan)])
        let plan = try await service(transport).calculate(starterRequest)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "POST")
        #expect(sent.path == "/v1/workspaces/ws-1/yeast-starters/calculate")
        let body = try sent.json()
        #expect(body["yeast_id"] as? String == "y1")
        #expect(body["quantity"] as? Int == 1)
        #expect(body["packaged_on"] as? String == "2026-08-01")
        #expect(body["method"] as? String == "stir_plate")
        #expect(body["target_cells_billion"] as? Double == 223)
        #expect(plan.viabilityPct == 71)
        #expect(plan.steps.count == 1)
    }

    @Test @MainActor
    func cancelledSearchIsNotAFailure() async {
        let store = IPadE13StarterStore(service: CancelledStarterService())
        let search = Task { await store.loadYeasts(query: "a") }
        search.cancel()
        await search.value

        #expect(store.yeasts == .loading)
    }

    @Test(arguments: [(403, IPadE13StarterResult.denied), (422, .invalid), (500, .failed)])
    @MainActor
    func failureSetsTheResult(status: Int, result: IPadE13StarterResult) async {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(status)])
        let store = IPadE13StarterStore(service: service(transport))
        await store.calculate(starterRequest)
        #expect(store.result == result)
    }

    /// The transport has no second reply, so the request gets no answer.
    @Test @MainActor func lostAnswerIsAFailure() async {
        let store = IPadE13StarterStore(service: service(QueuedTransport([QueuedTransport.session()])))
        await store.calculate(starterRequest)
        #expect(store.result == .failed)
    }

    @Test func searchSendsTheTextAndFollowsTheCursor() async throws {
        let first = """
        {"items":[{"id":"y1","name":"Ale One",\(yeastFields)}],"next_cursor":"page2"}
        """
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: first),
            .init(body: """
            {"items":[{"id":"y2","name":"Ale Two",\(yeastFields)}],"next_cursor":null}
            """),
        ])
        let yeasts = try await service(transport).yeasts(query: "ale")

        let paths = await transport.requests.map(\.path)
        #expect(paths.count == 3)
        #expect(paths[1].contains("q=ale"))
        #expect(paths[2].contains("cursor=page2"))
        #expect(yeasts.map(\.id) == ["y1", "y2"])
    }

    @Test @MainActor func theChosenYeastStaysInTheOptions() {
        let chosen = IPadE13Yeast(id: "y1", name: "Ale", manufacturer: nil)
        #expect(IPadE13StarterStore.options([], chosen: chosen) == [chosen])
        #expect(IPadE13StarterStore.options([chosen], chosen: chosen) == [chosen])
    }

    @Test @MainActor func aYeastWithoutCellCountHasItsOwnResult() async {
        let refusal = """
        {"code":"validation_failed","status":422,"title":"No",
         "errors":[{"field":"/yeast_id","code":"yeast_cells_missing"}]}
        """
        let transport = QueuedTransport([QueuedTransport.session(), .init(status: 422, body: refusal)])
        let store = IPadE13StarterStore(service: service(transport))
        await store.calculate(starterRequest)
        #expect(store.result == .noCellCount)
    }

    @Test func draftNeedsEveryServerInput() {
        let english = Locale(identifier: "en_US")
        var draft = IPadE13StarterDraft()
        draft.yeastID = "y1"
        draft.volume = "20"
        draft.og = "1.050"
        #expect(draft.request(locale: english) == nil)
        draft.targetCells = "223"
        #expect(draft.request(locale: english)?.ogSG == 1.05)
    }
}

/// A yeast without a cell count in the library (#1990).
struct IPadE13StarterCellsTests {
    @Test(arguments: [("{}", true), (#"{"total_cells_billion":null}"#, true),
                      (#"{"total_cells_billion":0}"#, true), (#"{"total_cells_billion":200}"#, false)])
    func theListTellsWhichYeastNeedsTheCount(detail: String, needsCells: Bool) async throws {
        let page = yeastPage.replacingOccurrences(of: #""detail":{}"#, with: #""detail":"# + detail)
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: page)])
        let yeasts = try await LiveIPadE13StarterService(api: transport.api).yeasts(query: "")
        #expect(yeasts.map(\.needsCells) == [needsCells])
    }

    @Test func theCountIsNecessaryOnlyForAYeastWithoutOne() {
        let english = Locale(identifier: "en_US")
        var draft = IPadE13StarterDraft()
        draft.volume = "20"
        draft.og = "1.050"
        draft.targetCells = "223"
        draft.choose(IPadE13Yeast(id: "y1", name: "Ale", manufacturer: nil, needsCells: true))
        #expect(draft.request(locale: english) == nil)
        draft.cellsPerPack = "0"
        #expect(draft.request(locale: english) == nil)
        draft.cellsPerPack = "100"
        #expect(draft.request(locale: english)?.cellsPerPackBillion == 100)

        draft.choose(IPadE13Yeast(id: "y2", name: "Lager", manufacturer: nil))
        #expect(draft.cellsPerPack.isEmpty)
        #expect(draft.request(locale: english)?.cellsPerPackBillion == nil)
        #expect(draft.request(locale: english) != nil)
    }

    @Test func theTypedCountGoesToTheServer() async throws {
        var request = starterRequest
        request.cellsPerPackBillion = 100
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: starterPlan)])
        _ = try await LiveIPadE13StarterService(api: transport.api).calculate(request)
        let body = try #require(await transport.requests.last).json()
        #expect(body["cells_per_pack_billion"] as? Double == 100)
    }
}

/// Answers as a cancelled request does.
private struct CancelledStarterService: IPadE13StarterService {
    func yeasts(query _: String) async throws -> [IPadE13Yeast] {
        throw URLError(.cancelled)
    }

    func calculate(_: IPadE13StarterRequest) async throws -> IPadE13StarterPlan {
        throw URLError(.cancelled)
    }
}
