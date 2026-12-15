@testable import Demleme
import Foundation
import Testing

private struct StubIPadE09Service: IPadE01E10Service {
    let overviewSnapshot: IPadScreenSnapshot

    init(overview: IPadScreenSnapshot) {
        overviewSnapshot = overview
    }

    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        overviewSnapshot
    }

    func detail(_ screen: IPadScreenKey, recordID: String) async throws -> IPadScreenSnapshot {
        overviewSnapshot
    }
}

@MainActor
struct IPadE09StoreTests {
    @Test func productionBoardPublishesVesselsAndBatches() async {
        let snapshot = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: "Vessels",
                    records: [
                        IPadScreenRecord(
                            id: "vessel-1",
                            title: "Fermenter",
                            summary: "active",
                            fields: []
                        )
                    ]
                ),
                IPadScreenSection(
                    title: "Batches",
                    records: [
                        IPadScreenRecord(
                            id: "batch-1",
                            title: "Pale ale",
                            summary: "fermenting",
                            fields: []
                        )
                    ]
                ),
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE09Service(overview: snapshot))
        await store.load(.e09)
        #expect(store.screen == .e09)
        #expect(store.phase == .ready(snapshot))
    }

    @Test func productionBoardRecordsDoNotOpenDetail() async {
        let snapshot = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: "Vessels",
                    records: [
                        IPadScreenRecord(
                            id: "vessel-1",
                            title: "Fermenter",
                            summary: nil,
                            fields: []
                        )
                    ]
                )
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE09Service(overview: snapshot))
        await store.load(.e09)
        let record = snapshot.sections[0].records[0]
        #expect(!store.canOpen(record: record))
        await store.open(record: record)
        #expect(store.phase == .ready(snapshot))
    }
}
