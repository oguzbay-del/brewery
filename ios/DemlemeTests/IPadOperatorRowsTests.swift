@testable import Demleme
import Foundation
import Testing

/// The iPad Today and Calendar rows show names and words, not identifiers and server codes.
struct IPadOperatorRowsTests {
    private let id = "0192f1c0-7a3b-7000-8000-000000000201"

    @Test("An active batch shows its name and the stage word")
    func activeBatch() {
        let rows = IPadOperatorRows.activeBatches(
            [["batch_id": id, "stage": "fermenting"]],
            names: [id: "House IPA"],
            locale: .tr
        )
        #expect(rows.first?.title == "House IPA")
        #expect(rows.first?.summary == "Fermantasyon")
        #expect(rows.first?.fields.isEmpty == true)
    }

    @Test("A batch without a name shows the short identifier")
    func unknownBatch() {
        let rows = IPadOperatorRows.dueTasks(
            [["batch_id": id, "step_id": "s1", "kind": "dry_hop"]],
            names: [:],
            locale: .en
        )
        #expect(rows.first?.id == "s1")
        #expect(rows.first?.title == "Dry hop")
        #expect(rows.first?.summary == "Batch 0192f1c0")
    }

    @Test("A calendar day keeps its date and shows no identifier")
    func calendar() {
        let rows = IPadOperatorRows.calendarRecords(
            [["batch_id": id, "code": "B-0001", "name": "House IPA", "stage": "planned",
              "planned_date": "2026-11-28"]],
            locale: .en
        )
        #expect(rows.first?.title == "House IPA")
        #expect(rows.first?.fields.map(\.value) == ["B-0001", "Nov 28, 2026"])
    }

    @Test("The backward plan shows the brew day and the stage days")
    func plan() {
        let record = IPadOperatorRows.planRecord(
            ["brew_date": "2026-10-30", "ready_date": "2026-11-27", "fermentation_days": 14,
             "conditioning_days": 14],
            locale: .en
        )
        #expect(record.fields.map(\.value) == ["Oct 30, 2026", "14 days", "14 days", "Nov 27, 2026"])
    }

    @Test("The batch list gives names by identifier")
    func names() {
        let data = Data(#"{"items":[{"id":"b1","code":"B-1","name":"Stout"}]}"#.utf8)
        #expect(IPadOperatorRows.batchNames(data) == ["b1": "Stout"])
    }
}
