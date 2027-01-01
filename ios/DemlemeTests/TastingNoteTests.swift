@testable import Demleme
import Foundation
import HTTPTypes
import Testing

@MainActor
struct TastingNoteTests {
    private static let summary = """
    {"batch":{"id":"b1","code":"B-1","stage":"completed","version":4,"tasting_note":"Dry."}}
    """

    @Test("The iPhone note goes as a merge patch with If-Match")
    func save() async throws {
        let transport = DailyTransport([
            "batch_summary": (200, Self.summary),
            "batch_update": (200, "{}"),
        ])
        let services = DailyTransport.services(transport)
        let store = IPadE15BatchSummaryStore(
            service: LiveIPadE15BatchSummaryService(api: services.api, workspace: services.workspace),
            batchID: "b1"
        )
        await store.load()

        await store.saveTastingNote("Crisp.")

        let request = try #require(await transport.requests("batch_update").first)
        #expect(request.headers[.contentType]?.hasPrefix("application/merge-patch+json") == true)
        #expect(request.headers[.ifMatch] == "\"4\"")
        #expect(request.body.contains("\"tasting_note\":\"Crisp.\""))
    }

    @Test("The menu has the tasting note on the iPhone only")
    func links() {
        #expect(BatchDailyLinks.links(isPad: false) == [.paper, .fermentation, .tasting, .files])
        #expect(BatchDailyLinks.links(isPad: true) == [.paper, .fermentation, .files])
    }

    @Test("A note can be saved when it changed and is in the server limit")
    func limits() {
        #expect(!TastingNoteView.canSave("Dry.", stored: "Dry."))
        #expect(TastingNoteView.canSave("", stored: "Dry."))
        #expect(!TastingNoteView.canSave(String(repeating: "a", count: 4001), stored: ""))
        #expect(TastingNoteView.message(.stale) == UiText.text("daily.stale"))
    }
}
