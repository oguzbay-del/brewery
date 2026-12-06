@testable import Demleme
import Foundation
import Testing

private enum StubScreenFailure: Error, Sendable {
    case noWorkspace
    case api(APIError)
    case unexpected
}

private struct StubIPadE01E10Service: IPadE01E10Service {
    let overviewSnapshot: IPadScreenSnapshot
    let detailSnapshot: IPadScreenSnapshot
    let overviewFailure: StubScreenFailure?
    let detailFailure: StubScreenFailure?

    init(
        overview: IPadScreenSnapshot = StubIPadE01E10Service.readySnapshot,
        detail: IPadScreenSnapshot = StubIPadE01E10Service.readySnapshot,
        overviewFailure: StubScreenFailure? = nil,
        detailFailure: StubScreenFailure? = nil
    ) {
        overviewSnapshot = overview
        detailSnapshot = detail
        self.overviewFailure = overviewFailure
        self.detailFailure = detailFailure
    }

    func overview(_ screen: IPadScreenKey) async throws -> IPadScreenSnapshot {
        try throwIfNeeded(overviewFailure)
        return overviewSnapshot
    }

    func detail(_ screen: IPadScreenKey, recordID: String) async throws -> IPadScreenSnapshot {
        try throwIfNeeded(detailFailure)
        return detailSnapshot
    }

    private func throwIfNeeded(_ failure: StubScreenFailure?) throws {
        guard let failure else { return }
        switch failure {
        case .noWorkspace: throw IPadE01E10ServiceError.noWorkspace
        case .api(let error): throw error
        case .unexpected: throw URLError(.cannotConnectToHost)
        }
    }

    static let readySnapshot = IPadScreenSnapshot(
        sections: [
            IPadScreenSection(
                title: "Records",
                records: [
                    IPadScreenRecord(
                        id: "record-1",
                        title: "Server record",
                        summary: "active",
                        fields: [IPadRecordField(label: "Status", value: "Active")]
                    )
                ]
            )
        ]
    )
}

struct IPadE01E10MetadataTests {
    @Test func everyScreenKeepsItsConceptPanelAndMode() {
        struct Expectation {
            let screen: IPadScreenKey
            let panel: String
            let mode: IPadProductMode
        }

        let expected = [
            Expectation(screen: .e01, panel: "pane-wiz", mode: .home),
            Expectation(screen: .e02, panel: "pane-ed", mode: .home),
            Expectation(screen: .e03, panel: "pane-tl", mode: .home),
            Expectation(screen: .e04, panel: "pane-bd", mode: .home),
            Expectation(screen: .e05, panel: "pane-pp", mode: .home),
            Expectation(screen: .e06, panel: "pane-fe", mode: .home),
            Expectation(screen: .e07, panel: "pane-inv", mode: .home),
            Expectation(screen: .e08, panel: "pane-st", mode: .home),
            Expectation(screen: .e09, panel: "pane-pr", mode: .business),
            Expectation(screen: .e10, panel: "pane-ob", mode: .home),
        ]
        for expectation in expected {
            #expect(expectation.screen.panelID == expectation.panel)
            #expect(expectation.screen.mode == expectation.mode)
            #expect(!expectation.screen.apiNames.isEmpty)
            #expect(expectation.screen.implementationGap != nil)
        }
    }

    @Test func everyScreenHasDifferentTurkishAndEnglishTitles() {
        for screen in IPadScreenKey.allCases {
            let turkish = IPadText.screenTitle(screen, locale: .tr)
            let english = IPadText.screenTitle(screen, locale: .en)
            #expect(!turkish.isEmpty)
            #expect(!english.isEmpty)
            #expect(turkish != english)
        }
    }
}

@MainActor
struct IPadE01E10StoreTests {
    @Test func loadPublishesReadySnapshot() async {
        let store = IPadE01E10Store(service: StubIPadE01E10Service())
        await store.load(.e02)
        #expect(store.screen == .e02)
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }

    @Test func loadPublishesEmptyState() async {
        let snapshot = IPadScreenSnapshot(
            sections: [IPadScreenSection(title: "Records", records: [])]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(overview: snapshot))
        await store.load(.e01)
        #expect(store.phase == .empty)
    }

    @Test func noWorkspaceUsesPermissionState() async {
        let store = IPadE01E10Store(
            service: StubIPadE01E10Service(overviewFailure: .noWorkspace)
        )
        await store.load(.e10)
        #expect(store.phase == .permission(.noWorkspace))
    }

    @Test func forbiddenUsesPermissionState() async {
        let error = APIError.problem(code: "forbidden", status: 403, requestId: "req-403", title: nil)
        let store = IPadE01E10Store(
            service: StubIPadE01E10Service(overviewFailure: .api(error))
        )
        await store.load(.e08)
        #expect(store.phase == .permission(.forbidden))
    }

    @Test func requestFailureKeepsRequestIDForRetry() async {
        let error = APIError.problem(code: "server_error", status: 500, requestId: "req-500", title: nil)
        let store = IPadE01E10Store(
            service: StubIPadE01E10Service(overviewFailure: .api(error))
        )
        await store.load(.e09)
        #expect(store.phase == .failed(.request(requestID: "req-500")))
    }

    @Test func recordDetailReturnsToOverview() async {
        let detail = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: "Steps",
                    records: [
                        IPadScreenRecord(
                            id: "step-1",
                            title: "Mash",
                            summary: "pending",
                            fields: []
                        )
                    ]
                )
            ]
        )
        let service = StubIPadE01E10Service(
            detail: detail
        )
        let store = IPadE01E10Store(service: service)
        await store.load(.e04)
        let record = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        await store.open(record: record)
        #expect(store.phase == .detail(detail, recordID: record.id, title: record.title))
        store.closeDetail()
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }

    @Test func aScreenWithoutDetailIgnoresOpen() async {
        let store = IPadE01E10Store(service: StubIPadE01E10Service())
        await store.load(.e09)
        let record = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        await store.open(record: record)
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }

    @Test func detailRowsCannotOpenAnotherDetail() async {
        let detail = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: "Steps",
                    records: [
                        IPadScreenRecord(id: "step-1", title: "Mash", summary: nil, fields: [])
                    ]
                )
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(detail: detail))
        await store.load(.e04)
        let overviewRecord = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        await store.open(record: overviewRecord)
        await store.open(record: detail.sections[0].records[0])
        #expect(store.phase == .detail(detail, recordID: overviewRecord.id, title: overviewRecord.title))
    }

    @Test func stockScreenShowsEmptyStateWhenServerReturnsNoRecords() async {
        let empty = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(title: IPadText.section(.stockTotals), records: []),
                IPadScreenSection(title: IPadText.section(.stockLots), records: []),
                IPadScreenSection(title: IPadText.section(.shopping), records: []),
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(overview: empty))
        await store.load(.e07)
        #expect(store.screen == .e07)
        #expect(store.phase == .empty)
    }

    @Test func stockScreenShowsServerRecordsInReadyState() async {
        let snapshot = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.section(.stockTotals),
                    records: [
                        IPadScreenRecord(
                            id: "total-1",
                            title: "Total",
                            summary: nil,
                            fields: [
                                IPadRecordField(
                                    label: IPadText.fieldLabel("quantity"),
                                    value: "10"
                                )
                            ]
                        )
                    ]
                )
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(overview: snapshot))
        await store.load(.e07)
        #expect(store.screen == .e07)
        #expect(store.phase == .ready(snapshot))
    }

    @Test func stockScreenRecordsDoNotOpenDetail() async {
        let snapshot = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.section(.stockLots),
                    records: [
                        IPadScreenRecord(id: "lot-1", title: "Lot", summary: nil, fields: [])
                    ]
                )
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(overview: snapshot))
        await store.load(.e07)
        let record = snapshot.sections[0].records[0]
        #expect(store.canOpen(record: record) == false)
        await store.open(record: record)
        #expect(store.phase == .ready(snapshot))
    }
}
