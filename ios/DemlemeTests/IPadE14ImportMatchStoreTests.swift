@testable import Demleme
import Foundation
import XCTest

@MainActor
final class IPadE14ImportMatchStoreTests: XCTestCase {
    func testLoadShowsMatchRows() async {
        let store = store(outcome: .snapshot(Self.snapshot(matches: [Self.match(id: "m1")])))
        await store.load()
        guard case let .loaded(snapshot) = store.phase else {
            XCTFail("The load must show the loaded state.")
            return
        }
        XCTAssertEqual(snapshot.matches.map(\.id), ["m1"])
        XCTAssertFalse(store.isApplying)
    }

    func testLoadWithNoMatchShowsEmptyState() async {
        let store = store(outcome: .snapshot(Self.snapshot(matches: [])))
        await store.load()
        XCTAssertEqual(store.phase, .empty)
    }

    func testLoadFailureShowsFailedState() async {
        let store = store(outcome: .failure(.unreadableResponse))
        await store.load()
        guard case .failed = store.phase else {
            XCTFail("The load must show the failed state.")
            return
        }
    }

    func testNoWorkspaceShowsNoWorkspaceFailure() async {
        let store = store(outcome: .failure(.noWorkspace))
        await store.load()
        XCTAssertEqual(store.phase, .failed(.noWorkspace))
    }

    func testMissingImportIDShowsEmptyState() async {
        let store = IPadE14ImportMatchStore(
            service: FakeImportMatchService(outcome: .failure(.noWorkspace)),
            importID: nil
        )
        await store.load()
        XCTAssertEqual(store.phase, .empty)
        XCTAssertFalse(store.isApplying)
    }

    func testApplyShowsAppliedRows() async {
        let store = store(outcome: .snapshot(Self.snapshot(matches: [Self.match(id: "m2")])))
        await store.load()
        await store.apply()
        guard case let .loaded(snapshot) = store.phase else {
            XCTFail("The apply must show the loaded state.")
            return
        }
        XCTAssertEqual(snapshot.matches.map(\.id), ["m2"])
        XCTAssertFalse(store.isApplying)
    }

    func testStartShowsRowsOfTheNewImport() async {
        let store = IPadE14ImportMatchStore(
            service: FakeImportMatchService(
                outcome: .snapshot(Self.snapshot(matches: [Self.match(id: "m3")]))
            ),
            importID: nil
        )
        await store.load()
        await store.start(file: Data("<RECIPES/>".utf8), fileName: "pale.xml")
        guard case let .loaded(snapshot) = store.phase else {
            XCTFail("The start must show the loaded state.")
            return
        }
        XCTAssertEqual(snapshot.matches.map(\.id), ["m3"])
    }

    func testUnreadableFileShowsFailedState() {
        let store = store(outcome: .failure(.noWorkspace))
        store.fileUnreadable()
        XCTAssertEqual(store.phase, .failed(.request(requestID: nil)))
    }

    func testApplyFailureShowsFailedState() async {
        let store = store(outcome: .failure(.unreadableResponse))
        await store.load()
        await store.apply()
        guard case .failed = store.phase else {
            XCTFail("The apply must show the failed state.")
            return
        }
    }
}

private extension IPadE14ImportMatchStoreTests {
    static let importID = "imp_001"

    static func snapshot(matches: [ImportMatch]) -> ImportMatchSnapshot {
        ImportMatchSnapshot(
            job: ImportMatchJob(id: importID, status: "ready", sourceName: "hops.csv"),
            matches: matches
        )
    }

    static func match(id: String) -> ImportMatch {
        ImportMatch(
            id: id,
            sourceName: "Cascade",
            targetName: "Cascade (US)",
            kind: "hop",
            status: "matched"
        )
    }

    func store(outcome: FakeOutcome) -> IPadE14ImportMatchStore {
        IPadE14ImportMatchStore(
            service: FakeImportMatchService(outcome: outcome),
            importID: Self.importID
        )
    }
}

private enum FakeOutcome: Sendable {
    case snapshot(ImportMatchSnapshot)
    case failure(IPadE14ImportMatchServiceError)
}

private struct FakeImportMatchService: IPadE14ImportMatchService {
    let outcome: FakeOutcome

    func createImport(file: Data, fileName: String?) async throws -> ImportMatchSnapshot {
        try snapshot()
    }

    func loadImport(id: String) async throws -> ImportMatchSnapshot {
        try snapshot()
    }

    func applyImport(id: String) async throws -> ImportMatchSnapshot {
        try snapshot()
    }

    private func snapshot() throws -> ImportMatchSnapshot {
        switch outcome {
        case let .snapshot(value):
            value
        case let .failure(error):
            throw error
        }
    }
}
