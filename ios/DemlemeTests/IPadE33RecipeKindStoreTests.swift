import XCTest

@testable import Demleme

@MainActor
final class IPadE33RecipeKindStoreTests: XCTestCase {
    private func makeSnapshot(_ titles: [String]) -> IPadScreenSnapshot {
        IPadScreenSnapshot(
            sections: titles.map { title in
                IPadScreenSection(
                    title: title,
                    records: [
                        IPadScreenRecord(
                            id: "\(title)-1",
                            title: "\(title) 1",
                            summary: nil,
                            fields: []
                        )
                    ]
                )
            }
        )
    }

    func testLoadProducesReadyPhase() async {
        let snapshot = makeSnapshot(["Meads", "Ciders", "Seltzers"])
        let service = StubService(overview: { snapshot }, detail: { _ in snapshot })
        let store = IPadE33RecipeKindStore(service: service)

        await store.load()

        XCTAssertEqual(store.phase, .ready(snapshot))
    }

    func testLoadWithEmptySnapshotProducesEmptyPhase() async {
        let snapshot = IPadScreenSnapshot(sections: [])
        let service = StubService(overview: { snapshot }, detail: { _ in snapshot })
        let store = IPadE33RecipeKindStore(service: service)

        await store.load()

        XCTAssertEqual(store.phase, .empty)
    }

    func testReloadCallsOverviewTwice() async {
        let snapshot = makeSnapshot(["Meads"])
        let service = StubService(overview: { snapshot }, detail: { _ in snapshot })
        let store = IPadE33RecipeKindStore(service: service)

        await store.load()
        await store.reload()

        XCTAssertEqual(service.overviewCallCount, 2)
    }

    func testOpenProducesDetailPhase() async {
        let listSnapshot = makeSnapshot(["Meads"])
        let detailSnapshot = makeSnapshot(["Details"])
        let service = StubService(
            overview: { listSnapshot },
            detail: { _ in detailSnapshot }
        )
        let store = IPadE33RecipeKindStore(service: service)

        await store.load()
        guard case let .ready(snapshot) = store.phase,
              let record = snapshot.sections.first?.records.first else {
            return XCTFail("expected ready phase with one record")
        }
        await store.open(record: record)

        XCTAssertEqual(
            store.phase,
            .detail(detailSnapshot, recordID: record.id, title: record.title)
        )
    }

    func testCloseDetailReturnsToReadyPhase() async {
        let listSnapshot = makeSnapshot(["Meads"])
        let detailSnapshot = makeSnapshot(["Details"])
        let service = StubService(
            overview: { listSnapshot },
            detail: { _ in detailSnapshot }
        )
        let store = IPadE33RecipeKindStore(service: service)

        await store.load()
        guard case let .ready(snapshot) = store.phase,
              let record = snapshot.sections.first?.records.first else {
            return XCTFail("expected ready phase with one record")
        }
        await store.open(record: record)
        store.closeDetail()

        XCTAssertEqual(store.phase, .ready(listSnapshot))
    }

    func testNoWorkspaceFailureProducesPermissionPhase() async {
        let service = StubService(
            overview: { throw IPadE33RecipeKindServiceError.noWorkspace },
            detail: { _ in throw IPadE33RecipeKindServiceError.noWorkspace }
        )
        let store = IPadE33RecipeKindStore(service: service)

        await store.load()

        XCTAssertEqual(store.phase, .permission(.noWorkspace))
    }
}

private final class StubService: IPadE33RecipeKindService, @unchecked Sendable {
    private let overviewHandler: @Sendable () async throws -> IPadScreenSnapshot
    private let detailHandler: @Sendable (String) async throws -> IPadScreenSnapshot
    private(set) var overviewCallCount = 0
    private(set) var detailCallCount = 0

    init(
        overview: @Sendable @escaping () async throws -> IPadScreenSnapshot,
        detail: @Sendable @escaping (String) async throws -> IPadScreenSnapshot
    ) {
        self.overviewHandler = overview
        self.detailHandler = detail
    }

    func overview() async throws -> IPadScreenSnapshot {
        overviewCallCount += 1
        return try await overviewHandler()
    }

    func detail(recordID: String) async throws -> IPadScreenSnapshot {
        detailCallCount += 1
        return try await detailHandler(recordID)
    }
}
