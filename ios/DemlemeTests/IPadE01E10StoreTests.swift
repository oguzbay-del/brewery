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

    @Test func paperScreenUsesOnlyScannedDocumentOperations() {
        let screen = IPadScreenKey.e05
        #expect(screen.panelID == "pane-pp")
        #expect(screen.mode == .home)
        #expect(screen.apiNames == ["scanned_document_list", "scanned_document_get"])
        #expect(screen.hasDetail(for: "record-1"))
        #expect(!screen.hasDetail(for: ""))
    }

    @Test func firstLaunchUsesOnlySessionAndEquipmentAPIs() {
        #expect(IPadScreenKey.e10.apiNames == ["me_session_get", "equipment_list"])
        #expect(IPadScreenKey.e10.panelID == "pane-ob")
        #expect(IPadScreenKey.e10.mode == .home)
        #expect(!IPadScreenKey.e10.hasDetail(for: "record-1"))
    }

    @Test func e04UsesOnlyDeclaredBrewDayAPIs() {
        let expected: Set<String> = [
            "batch_list", "batchstep_list", "brewdaypackage_latest"
        ]
        #expect(Set(IPadScreenKey.e04.apiNames) == expected)
        #expect(IPadScreenKey.e04.panelID == "pane-bd")
        #expect(IPadScreenKey.e04.mode == .home)
        #expect(IPadScreenKey.e04.hasDetail(for: "batch-1"))
        #expect(!IPadScreenKey.e04.hasDetail(for: ""))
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

    @Test func wizardPublishesEquipmentAndStyleSections() async {
        let snapshot = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.section(.equipment),
                    records: [
                        IPadScreenRecord(
                            id: "equipment-1",
                            title: "10 gal kettle",
                            summary: "kettle",
                            fields: [IPadRecordField(label: IPadText.fieldLabel("status"), value: "active")]
                        )
                    ]
                ),
                IPadScreenSection(
                    title: IPadText.section(.styleGuides),
                    records: [
                        IPadScreenRecord(
                            id: "guide-1",
                            title: "BJCP 2021",
                            summary: nil,
                            fields: []
                        )
                    ]
                ),
                IPadScreenSection(
                    title: IPadText.section(.styles),
                    records: [
                        IPadScreenRecord(
                            id: "style-1",
                            title: "American Pale Ale",
                            summary: nil,
                            fields: []
                        )
                    ]
                ),
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(overview: snapshot))
        await store.load(.e01)
        #expect(store.screen == .e01)
        #expect(store.phase == .ready(snapshot))
        #expect(snapshot.recordCount == 3)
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

    @Test func recipeEditorLoadsRecipeListAndOpensRecordDetail() async {
        let store = IPadE01E10Store(service: StubIPadE01E10Service())
        await store.load(.e02)
        #expect(store.screen == .e02)
        let record = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        #expect(store.canOpen(record: record))
        await store.open(record: record)
        #expect(
            store.phase == .detail(
                StubIPadE01E10Service.readySnapshot,
                recordID: record.id,
                title: record.title
            )
        )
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

    @Test func settingsScreenPublishesReadySnapshot() async {
        let snapshot = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.section(.settings),
                    records: [
                        IPadScreenRecord(
                            id: "settings-record",
                            title: IPadText.section(.settings),
                            summary: nil,
                            fields: [
                                IPadRecordField(
                                    label: IPadText.fieldLabel("color_unit"),
                                    value: "srm"
                                ),
                                IPadRecordField(
                                    label: IPadText.fieldLabel("gravity_unit"),
                                    value: "sg"
                                ),
                            ]
                        )
                    ]
                )
            ]
        )
        let store = IPadE01E10Store(
            service: StubIPadE01E10Service(overview: snapshot)
        )
        await store.load(.e08)
        #expect(store.screen == .e08)
        #expect(store.phase == .ready(snapshot))
    }

    @Test func settingsScreenHasNoDetail() async {
        let store = IPadE01E10Store(service: StubIPadE01E10Service())
        await store.load(.e08)
        let record = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        await store.open(record: record)
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }

    @Test func wizardRecordsDoNotOpenADetail() async {
        let store = IPadE01E10Store(service: StubIPadE01E10Service())
        await store.load(.e01)
        let record = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        #expect(store.canOpen(record: record) == false)
        await store.open(record: record)
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }

    @Test func settingsScreenUsesHomeModeAndPanel() {
        #expect(IPadScreenKey.e08.mode == .home)
        #expect(IPadScreenKey.e08.panelID == "pane-st")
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
}

extension IPadE01E10StoreTests {
    @Test func paperScreenLoadsScannedDocumentList() async {
        let store = IPadE01E10Store(service: StubIPadE01E10Service())
        await store.load(.e05)
        #expect(store.screen == .e05)
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }

    @Test func paperScreenWithoutDocumentsUsesEmptyState() async {
        let empty = IPadScreenSnapshot(
            sections: [IPadScreenSection(title: IPadText.section(.documents), records: [])]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(overview: empty))
        await store.load(.e05)
        #expect(store.phase == .empty)
    }

    @Test func paperScreenForbiddenUsesPermissionState() async {
        let error = APIError.problem(code: "forbidden", status: 403, requestId: "req-403", title: nil)
        let store = IPadE01E10Store(
            service: StubIPadE01E10Service(overviewFailure: .api(error))
        )
        await store.load(.e05)
        #expect(store.phase == .permission(.forbidden))
    }

    @Test func paperDetailReturnsToDocumentList() async {
        let papers = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: IPadText.section(.documents),
                    records: [
                        IPadScreenRecord(
                            id: "record-1",
                            title: "brew_log",
                            summary: nil,
                            fields: []
                        )
                    ]
                )
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(detail: papers))
        await store.load(.e05)
        let record = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        await store.open(record: record)
        #expect(store.phase == .detail(papers, recordID: record.id, title: record.title))
        store.closeDetail()
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }

    @Test func firstLaunchWithoutEquipmentPublishesReadySnapshot() async {
        let snapshot = IPadScreenSnapshot(
            sections: [
                IPadScreenSection(
                    title: "Account",
                    records: [
                        IPadScreenRecord(
                            id: "user-1",
                            title: "A",
                            summary: "signed in",
                            fields: []
                        )
                    ]
                ),
                IPadScreenSection(title: "Workspaces", records: []),
            ]
        )
        let store = IPadE01E10Store(service: StubIPadE01E10Service(overview: snapshot))
        await store.load(.e10)
        #expect(store.screen == .e10)
        #expect(store.phase == .ready(snapshot))
    }

    @Test func firstLaunchIgnoresRecordOpen() async {
        let store = IPadE01E10Store(service: StubIPadE01E10Service())
        await store.load(.e10)
        let record = StubIPadE01E10Service.readySnapshot.sections[0].records[0]
        await store.open(record: record)
        #expect(store.phase == .ready(StubIPadE01E10Service.readySnapshot))
    }
}
