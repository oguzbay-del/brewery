@testable import Demleme
import Foundation
import Testing

private struct E03StubService: IPadE01E10Service {
    var overviewSnapshot = E03StubService.recipes
    var detailSnapshot = E03StubService.recipes
    var failure: APIError?

    static let recipes = IPadScreenSnapshot(
        sections: [
            IPadScreenSection(
                title: "Recipes",
                records: [IPadScreenRecord(id: "record-1", title: "Pale ale", summary: nil, fields: [])]
            )
        ]
    )

    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        if let failure { throw failure }
        return overviewSnapshot
    }

    func detail(_ screen: IPadScreenKey, recordID: String) async throws -> IPadScreenSnapshot {
        detailSnapshot
    }
}

struct IPadE03MetadataTests {
    @Test func boilScheduleKeepsTimelinePanelAndRecipeAPIs() {
        #expect(IPadScreenKey.e03.panelID == "pane-tl")
        #expect(IPadScreenKey.e03.mode == .home)
        #expect(IPadScreenKey.e03.apiNames == ["recipe_list", "recipe_get"])
        #expect(IPadScreenKey.e03.hasDetail(for: "record-1"))
        #expect(!IPadScreenKey.e03.hasDetail(for: ""))
        #expect(IPadScreenKey.e03.implementationGap == IPadText.gap("boil_schedule_endpoint"))
    }

    @Test func boilScheduleSectionUsesCatalogText() {
        #expect(IPadText.section(.boilSchedule, locale: .tr) == "Kaynatma programı")
        #expect(IPadText.section(.boilSchedule, locale: .en) == "Boil schedule")
    }
}

@MainActor
struct IPadE03StoreTests {
    @Test func boilScheduleLoadsRecipeOverview() async {
        let store = IPadE01E10Store(service: E03StubService())
        await store.load(.e03)
        #expect(store.screen == .e03)
        #expect(store.phase == .ready(E03StubService.recipes))
    }

    @Test func boilScheduleEmptyOverviewUsesEmptyState() async {
        let empty = IPadScreenSnapshot(
            sections: [IPadScreenSection(title: "Recipes", records: [])]
        )
        let store = IPadE01E10Store(service: E03StubService(overviewSnapshot: empty))
        await store.load(.e03)
        #expect(store.phase == .empty)
    }

    @Test func boilScheduleOpensRecipeDetailAndReturns() async {
        let detail = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: "Boil schedule",
                    records: [IPadScreenRecord(id: "record-1", title: "Pale ale", summary: nil, fields: [])]
                )
            ]
        )
        let store = IPadE01E10Store(service: E03StubService(detailSnapshot: detail))
        await store.load(.e03)
        let record = E03StubService.recipes.sections[0].records[0]
        #expect(store.canOpen(record: record))
        await store.open(record: record)
        #expect(store.phase == .detail(detail, recordID: record.id, title: record.title))
        store.closeDetail()
        #expect(store.phase == .ready(E03StubService.recipes))
    }

    @Test func boilScheduleFailureUsesRetryState() async {
        let error = APIError.problem(code: "server_error", status: 500, requestId: "req-e03", title: nil)
        let store = IPadE01E10Store(service: E03StubService(failure: error))
        await store.load(.e03)
        #expect(store.phase == .failed(.request(requestID: "req-e03")))
    }
}
