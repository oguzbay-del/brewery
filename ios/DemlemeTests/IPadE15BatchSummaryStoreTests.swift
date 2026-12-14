import XCTest
@testable import Demleme

@MainActor
final class IPadE15BatchSummaryStoreTests: XCTestCase {
    func testLoadShowsReadyState() async {
        let summary = Self.sampleSummary()
        let store = Self.makeStore(read: .summary(summary), write: .summary(summary))

        await store.load()

        XCTAssertEqual(store.phase, .ready(summary))
        XCTAssertFalse(store.isSaving)
    }

    func testLoadWithNoValuesShowsEmptyState() async {
        let summary = IPadE15BatchSummary(
            batchID: "b-1",
            title: "Batch 24-07",
            status: nil,
            lines: [],
            tastingNote: nil
        )
        let store = Self.makeStore(read: .summary(summary), write: .summary(summary))

        await store.load()

        XCTAssertEqual(store.phase, .empty)
    }

    func testLoadWithRequestErrorShowsFailedState() async {
        let store = Self.makeStore(read: .failure(.unreadableResponse), write: .failure(.unreadableResponse))

        await store.load()

        XCTAssertEqual(store.phase, .failed(.unavailable))
    }

    func testLoadWithoutWorkspaceShowsPermissionFailure() async {
        let store = Self.makeStore(read: .failure(.noWorkspace), write: .failure(.noWorkspace))

        await store.load()

        XCTAssertEqual(store.phase, .failed(.noWorkspace))
        XCTAssertTrue(IPadE15BatchSummaryFailure.noWorkspace.isPermission)
    }

    func testSaveShowsTheNewSummary() async {
        let loaded = IPadE15BatchSummary(
            batchID: "b-1",
            title: "Batch 24-07",
            status: "fermenting",
            lines: [],
            tastingNote: nil
        )
        let updated = Self.sampleSummary()
        let store = Self.makeStore(read: .summary(loaded), write: .summary(updated))

        await store.load()
        XCTAssertEqual(store.phase, .ready(loaded))

        await store.save(actual: 19.5, for: Self.sampleSummary().lines[1])

        XCTAssertEqual(store.phase, .ready(updated))
        XCTAssertFalse(store.isSaving)
    }

    func testSaveWithRequestErrorShowsFailedState() async {
        let summary = Self.sampleSummary()
        let store = Self.makeStore(read: .summary(summary), write: .failure(.unreadableResponse))

        await store.load()
        await store.save(actual: 19.5, for: summary.lines[1])

        XCTAssertEqual(store.phase, .failed(.unavailable))
        XCTAssertFalse(store.isSaving)
    }

    private static func makeStore(
        read: FakeSummaryService.Outcome,
        write: FakeSummaryService.Outcome
    ) -> IPadE15BatchSummaryStore {
        IPadE15BatchSummaryStore(
            service: FakeSummaryService(read: read, write: write),
            batchID: "b-1"
        )
    }

    private static func sampleSummary() -> IPadE15BatchSummary {
        IPadE15BatchSummary(
            batchID: "b-1",
            title: "Batch 24-07",
            status: "fermenting",
            lines: [
                IPadE15Line(id: "og", kind: "og", label: nil, planned: 1.052, actual: 1.050, unitCode: "sg"),
                IPadE15Line(id: "volume", kind: "volume", label: nil, planned: 20, actual: 19.5, unitCode: "l")
            ],
            tastingNote: "Clean bitterness."
        )
    }
}

private struct FakeSummaryService: IPadE15BatchSummaryService {
    enum Outcome: Sendable {
        case summary(IPadE15BatchSummary)
        case failure(IPadE15BatchSummaryServiceError)
    }

    let read: Outcome
    let write: Outcome

    func summary(batchID: String) async throws -> IPadE15BatchSummary {
        switch read {
        case .summary(let value):
            return value
        case .failure(let error):
            throw error
        }
    }

    func saveActual(_ input: IPadE15ActualInput, batchID: String) async throws -> IPadE15BatchSummary {
        switch write {
        case .summary(let value):
            return value
        case .failure(let error):
            throw error
        }
    }
}
