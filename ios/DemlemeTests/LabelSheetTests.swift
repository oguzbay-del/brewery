@testable import Demleme
import Foundation
import HTTPTypes
import Testing

struct LabelSheetTests {
    @Test("The paper follows the region")
    func paper() {
        #expect(LabelSheetView.paper(region: "US") == "letter")
        #expect(LabelSheetView.paper(region: "TR") == "a4")
        #expect(LabelSheetView.paper(region: nil) == "a4")
    }

    @Test("The search looks in the code and in the name")
    func search() {
        let row = LabelSheetRow(id: "l-1", code: "L-204", name: "Pilsner malt")
        #expect(row.matches(" "))
        #expect(row.matches("l-2"))
        #expect(row.matches("PILS"))
        #expect(!row.matches("Citra"))
    }

    @Test("The rows of the lots show the lot code and the ingredient")
    func lotRows() async throws {
        let lots = #"{"items":[{"id":"l-1","lot_code":"L-204","ingredient_name":"Pilsner"}],"next_cursor":null}"#
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: lots)])
        let service = LiveLabelSheetService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        #expect(try await service.rows(.lot) == [LabelSheetRow(id: "l-1", code: "L-204", name: "Pilsner")])
    }
}

struct BatchOptionTests {
    @Test("A closed batch is not open and a planned batch has no yeast")
    func stages() {
        func batch(_ stage: String) -> BatchOption { BatchOption(id: "b", name: "Pale", code: "B-1", stage: stage) }
        #expect(batch("fermenting").isOpen && batch("fermenting").canHarvest)
        #expect(!batch("completed").isOpen && batch("completed").canHarvest)
        #expect(batch("planned").isOpen && !batch("planned").canHarvest)
        #expect(!batch("cancelled").isOpen && !batch("cancelled").canHarvest)
        #expect(batch("planned").title == "Pale (B-1)")
    }

    @Test("The picker reads the newest batches first")
    func loader() async throws {
        let page = #"{"items":[{"id":"b-1","name":"Pale","code":"B-1","stage":"fermenting"}],"next_cursor":null}"#
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: page)])
        let load = BatchOption.loader(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        #expect(try await load().map(\.id) == ["b-1"])
        #expect(await transport.requests.last?.path.contains("sort=-id") == true)
    }
}
