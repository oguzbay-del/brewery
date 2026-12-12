@testable import Demleme
import XCTest

@MainActor
final class IPadE36SearchStoreTests: XCTestCase {
    func testSearchLoadsResultsInServerOrder() async {
        let snapshot = IPadSearchSnapshot(
            query: "beer",
            records: [
                makeRecord(id: "b", title: "Second"),
                makeRecord(id: "a", title: "First"),
            ]
        )
        let service = StubSearchService(results: [.success(snapshot)])
        let store = IPadE36SearchStore(service: service)

        await store.search("beer")

        guard case .ready(let loaded) = store.phase else {
            return XCTFail("Expected ready, got \(store.phase)")
        }
        XCTAssertEqual(loaded.records.map(\.id), ["b", "a"])
        XCTAssertEqual(store.query, "beer")
    }

    func testSearchEmptyShowsEmptyPhase() async {
        let snapshot = IPadSearchSnapshot(query: "nothing", records: [])
        let service = StubSearchService(results: [.success(snapshot)])
        let store = IPadE36SearchStore(service: service)

        await store.search("nothing")

        XCTAssertEqual(store.phase, .empty)
        XCTAssertEqual(store.query, "nothing")
    }

    func testSearchEmptyQueryStaysIdle() async {
        let service = StubSearchService(results: [])
        let store = IPadE36SearchStore(service: service)

        await store.search("   ")

        XCTAssertEqual(store.phase, .idle)
        XCTAssertEqual(store.query, "")
    }

    func testSearchNoWorkspaceShowsPermissionPhase() async {
        let service = StubSearchService(
            results: [.failure(IPadE36SearchServiceError.noWorkspace)]
        )
        let store = IPadE36SearchStore(service: service)

        await store.search("beer")

        XCTAssertEqual(store.phase, .permission(.noWorkspace))
        XCTAssertEqual(store.query, "beer")
    }

    func testSearchUnreadableResponseShowsFailedPhase() async {
        let service = StubSearchService(
            results: [.failure(IPadE36SearchServiceError.unreadableResponse)]
        )
        let store = IPadE36SearchStore(service: service)

        await store.search("beer")

        XCTAssertEqual(store.phase, .failed(.unavailable))
    }

    func testClearResetsState() async {
        let snapshot = IPadSearchSnapshot(
            query: "beer",
            records: [makeRecord(id: "a", title: "First")]
        )
        let service = StubSearchService(results: [.success(snapshot)])
        let store = IPadE36SearchStore(service: service)

        await store.search("beer")
        store.clear()

        XCTAssertEqual(store.phase, .idle)
        XCTAssertEqual(store.query, "")
    }

    func testRetryRunsLastQuery() async {
        let snapshot = IPadSearchSnapshot(
            query: "beer",
            records: [makeRecord(id: "a", title: "First")]
        )
        let service = StubSearchService(results: [
            .failure(IPadE36SearchServiceError.unreadableResponse),
            .success(snapshot),
        ])
        let store = IPadE36SearchStore(service: service)

        await store.search("beer")
        await store.retry()

        guard case .ready(let loaded) = store.phase else {
            return XCTFail("Expected ready, got \(store.phase)")
        }
        XCTAssertEqual(loaded.query, "beer")
    }

    private func makeRecord(id: String, title: String) -> IPadSearchRecord {
        IPadSearchRecord(id: id, title: title, summary: nil, fields: [])
    }
}

private actor StubSearchService: IPadE36SearchService {
    private var results: [Result<IPadSearchSnapshot, any Error>]

    init(results: [Result<IPadSearchSnapshot, any Error>]) {
        self.results = results
    }

    func search(_ query: String) async throws -> IPadSearchSnapshot {
        guard !results.isEmpty else {
            throw IPadE36SearchServiceError.unreadableResponse
        }
        return try results.removeFirst().get()
    }
}
