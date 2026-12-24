@testable import Demleme
import XCTest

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
            metrics: [],
            steps: nil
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
            metrics: [],
            steps: IPadE15Steps(done: 1, total: 7)
        )
        let updated = Self.sampleSummary()
        let store = Self.makeStore(read: .summary(loaded), write: .summary(updated))

        await store.load()
        XCTAssertEqual(store.phase, .ready(loaded))

        await store.save(Self.sampleInput())

        XCTAssertEqual(store.phase, .ready(updated))
        XCTAssertFalse(store.isSaving)
    }

    func testSaveWithRequestErrorShowsFailedState() async {
        let summary = Self.sampleSummary()
        let store = Self.makeStore(read: .summary(summary), write: .failure(.unreadableResponse))

        await store.load()
        await store.save(Self.sampleInput())

        XCTAssertEqual(store.phase, .failed(.unavailable))
        XCTAssertFalse(store.isSaving)
    }

    func testResponseMapsServerValuesAsSent() throws {
        let json = """
        {"batch":{"code":"B-0001","id":"b-1"},
         "plan":{"og_sg":1.055,"fg_sg":1.012,"abv_pct":5.6,"volume_l":20.0},
         "actual":{"og_sg":1.057,"fg_sg":null,"abv_pct":null,"volume_l":19.5},
         "difference":{"og_sg":0.002,"fg_sg":null,"abv_pct":null,"volume_l":-0.5},
         "ingredients":[],"stage_events":[],
         "steps":{"done":1,"items":[],"total":7}}
        """
        let summary = try IPadE15BatchSummaryResponse.decode(Data(json.utf8), batchID: "b-1")

        XCTAssertEqual(summary.title, "B-0001")
        XCTAssertEqual(summary.metrics.map(\.id), ["og_sg", "fg_sg", "abv_pct", "volume_l"])
        XCTAssertEqual(
            summary.metrics[0],
            IPadE15Metric(id: "og_sg", planned: 1.055, actual: 1.057, difference: 0.002, unitCode: "sg")
        )
        XCTAssertNil(summary.metrics[1].actual)
        XCTAssertEqual(summary.metrics[3].difference, -0.5)
        XCTAssertEqual(summary.steps, IPadE15Steps(done: 1, total: 7))
    }

    func testResponseWithoutValuesIsEmpty() throws {
        let json = #"{"batch":{"code":"B-0002","id":"b-2"},"plan":{},"steps":{"done":0,"total":0}}"#
        let summary = try IPadE15BatchSummaryResponse.decode(Data(json.utf8), batchID: "b-2")

        XCTAssertTrue(summary.isEmpty)
        XCTAssertEqual(summary.title, "B-0002")
    }

    func testResponseThatIsNotAnObjectThrows() {
        XCTAssertThrowsError(try IPadE15BatchSummaryResponse.decode(Data("[]".utf8), batchID: "b-1")) { error in
            XCTAssertEqual(error as? IPadE15BatchSummaryServiceError, .unreadableResponse)
        }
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

    private static func sampleInput() -> IPadE15ActualInput {
        IPadE15ActualInput(lineKind: "fermentable", lineID: "l-1", amountKg: 4.6)
    }

    private static func sampleSummary() -> IPadE15BatchSummary {
        IPadE15BatchSummary(
            batchID: "b-1",
            title: "B-0001",
            metrics: [
                IPadE15Metric(id: "og_sg", planned: 1.055, actual: 1.057, difference: 0.002, unitCode: "sg"),
                IPadE15Metric(id: "volume_l", planned: 20, actual: 19.5, difference: -0.5, unitCode: "l")
            ],
            steps: IPadE15Steps(done: 1, total: 7)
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

    func transition(batchID: String, toStage _: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func deductStock(batchID _: String) async throws -> IPadE15Deduction {
        IPadE15Deduction(movements: [], skipped: [], warnings: [])
    }

    func saveTastingNote(_: String, batchID: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func stockModuleOn() async throws -> Bool { false }
}
