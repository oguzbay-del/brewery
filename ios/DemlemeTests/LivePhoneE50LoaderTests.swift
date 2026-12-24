@testable import Demleme
import Foundation
import Testing

private let lot = """
{"id":"lot-1","ingredient_id":"ing-1","ingredient_name":"Pilsner","ingredient_kind":"fermentable",
 "lot_code":"L-14","unit":"kg","quantity":20,"supplier":"Maltery","created_at":"2026-12-01T10:00:00Z",
 "updated_at":"2026-12-01T10:00:00Z","version":1}
"""

private let trace = """
{"lot":\(lot),"movements":[],"generated_at":"2026-12-22T10:00:00Z","containers":{"items":[]},
 "batches":[{"batch_id":"batch-000001","quantity":4.5,"consumed_at":"2026-12-02T09:00:00Z"}]}
"""

private let batch = """
{"id":"batch-000001","code":"B-0001","name":"House IPA","recipe_version_id":"rv-1","recipe_id":"r-1",
 "recipe_version_number":1,"stage":"planned","created_at":"2026-12-02T09:00:00Z",
 "updated_at":"2026-12-02T09:00:00Z","version":1}
"""

struct LivePhoneE50LoaderTests {
    @Test func loadFindsTheLotByCodeAndMapsTheBatches() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: "{\"items\":[\(lot)]}"),
            .init(body: trace),
            .init(body: batch),
        ])
        let loader = LivePhoneE50Loader(api: transport.api, locale: .en)
        let loaded = try await loader.load(lotCode: " l-14 ")
        let presentation = try #require(loaded)

        #expect(presentation.lotFields.first?.value == "L-14")
        #expect(presentation.batches.map(\.title) == ["B-0001 · House IPA"])
        #expect(presentation.batches.first?.detail?.hasPrefix("4.5 kg") == true)
        let paths = await transport.requests.map(\.path)
        #expect(paths.contains("/v1/workspaces/ws-1/stock/lots/lot-1/trace"))
    }

    @Test func loadReturnsNilWhenNoLotHasTheCode() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: "{\"items\":[\(lot)]}")])
        let loader = LivePhoneE50Loader(api: transport.api)

        let loaded = try await loader.load(lotCode: "Pilsner")
        #expect(loaded == nil)
    }

    @Test func serverErrorIsThrown() async {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(403)])
        let loader = LivePhoneE50Loader(api: transport.api)

        await #expect(throws: (any Error).self) {
            _ = try await loader.load(lotCode: "L-14")
        }
    }
}
