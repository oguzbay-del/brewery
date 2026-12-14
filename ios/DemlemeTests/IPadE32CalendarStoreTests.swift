import XCTest

@testable import Demleme

@MainActor
final class IPadE32CalendarStoreTests: XCTestCase {
    func testLoadCalendarSetsReadyPhase() async {
        let snapshot = IPadScreenSnapshot(sections: [
            IPadScreenSection(title: "Calendar", records: [
                IPadScreenRecord(id: "1", title: "Brew day", summary: "planned", fields: []),
            ]),
        ])
        let service = StubCalendarService(list: { _ in snapshot })
        let store = IPadE32CalendarStore(service: service)

        await store.load()

        guard case let .ready(loaded) = store.phase else {
            return XCTFail("Expected ready phase, got \(store.phase)")
        }
        XCTAssertEqual(loaded.sections.count, 1)
        XCTAssertEqual(loaded.sections.first?.records.count, 1)
    }

    func testPlanSetsPlannedPhaseAndSendsBodyFields() async {
        let snapshot = IPadScreenSnapshot(sections: [
            IPadScreenSection(title: "Plan", records: [
                IPadScreenRecord(id: "d1", title: "Day 1", summary: nil, fields: []),
            ]),
        ])
        let service = StubCalendarService(
            list: { _ in IPadScreenSnapshot(sections: []) },
            plan: { _ in snapshot }
        )
        let store = IPadE32CalendarStore(service: service)
        store.setRecipeVersionID(" 11111111-1111-1111-1111-111111111111 ")

        await store.plan()

        guard case let .planned(loaded) = store.phase else {
            return XCTFail("Expected planned phase, got \(store.phase)")
        }
        XCTAssertEqual(loaded.sections.count, 1)
        XCTAssertEqual(service.receivedPlan?.recipeVersionID, "11111111-1111-1111-1111-111111111111")
        XCTAssertEqual(service.receivedPlan?.readyDate.count, 10)
    }

    func testCanPlanNeedsValidRecipeVersionID() {
        let store = IPadE32CalendarStore(service: StubCalendarService(list: { _ in
            IPadScreenSnapshot(sections: [])
        }))
        XCTAssertFalse(store.canPlan)
        store.setRecipeVersionID("not-a-uuid")
        XCTAssertFalse(store.canPlan)
        store.setRecipeVersionID("11111111-1111-1111-1111-111111111111")
        XCTAssertTrue(store.canPlan)
    }

    func testLoadSendsVisibleMonthRange() async {
        let service = StubCalendarService(list: { _ in IPadScreenSnapshot(sections: []) })
        let store = IPadE32CalendarStore(service: service)
        var components = DateComponents()
        components.calendar = Calendar(identifier: .gregorian)
        components.year = 2026
        components.month = 2
        components.day = 15
        store.setVisibleMonth(components.date!)

        await store.load()

        XCTAssertEqual(service.receivedRange, IPadCalendarRange(from: "2026-02-01", to: "2026-02-28"))
    }

    func testLoadFailureSetsFailedPhase() async {
        let service = StubCalendarService(
            list: { _ in throw IPadE32CalendarServiceError.unreadableResponse }
        )
        let store = IPadE32CalendarStore(service: service)

        await store.load()

        guard case .failed = store.phase else {
            return XCTFail("Expected failed phase, got \(store.phase)")
        }
    }
}

private final class StubCalendarService: IPadE32CalendarService, @unchecked Sendable {
    private let listHandler: @Sendable (IPadCalendarRange) async throws -> IPadScreenSnapshot
    private let planHandler: @Sendable (IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot
    private(set) var receivedPlan: IPadCalendarPlanRequest?
    private(set) var receivedRange: IPadCalendarRange?

    init(
        list: @escaping @Sendable (IPadCalendarRange) async throws -> IPadScreenSnapshot,
        plan: @escaping @Sendable (IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot = { _ in
            throw IPadE32CalendarServiceError.unreadableResponse
        }
    ) {
        self.listHandler = list
        self.planHandler = plan
    }

    func loadCalendar(range: IPadCalendarRange) async throws -> IPadScreenSnapshot {
        receivedRange = range
        return try await listHandler(range)
    }

    func plan(_ request: IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot {
        receivedPlan = request
        return try await planHandler(request)
    }
}
