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
        let service = StubCalendarService(list: { snapshot })
        let store = IPadE32CalendarStore(service: service)

        await store.load()

        guard case let .ready(loaded) = store.phase else {
            return XCTFail("Expected ready phase, got \(store.phase)")
        }
        XCTAssertEqual(loaded.sections.count, 1)
        XCTAssertEqual(loaded.sections.first?.records.count, 1)
    }

    func testPlanSetsPlannedPhaseAndSendsTargetDate() async {
        let snapshot = IPadScreenSnapshot(sections: [
            IPadScreenSection(title: "Plan", records: [
                IPadScreenRecord(id: "d1", title: "Day 1", summary: nil, fields: []),
            ]),
        ])
        let service = StubCalendarService(
            list: { IPadScreenSnapshot(sections: []) },
            plan: { _ in snapshot }
        )
        let store = IPadE32CalendarStore(service: service)

        await store.plan()

        guard case let .planned(loaded) = store.phase else {
            return XCTFail("Expected planned phase, got \(store.phase)")
        }
        XCTAssertEqual(loaded.sections.count, 1)
        XCTAssertEqual(service.receivedTargetDate?.isEmpty, false)
    }

    func testLoadFailureSetsFailedPhase() async {
        let service = StubCalendarService(
            list: { throw IPadE32CalendarServiceError.unreadableResponse }
        )
        let store = IPadE32CalendarStore(service: service)

        await store.load()

        guard case .failed = store.phase else {
            return XCTFail("Expected failed phase, got \(store.phase)")
        }
    }
}

private final class StubCalendarService: IPadE32CalendarService, @unchecked Sendable {
    private let listHandler: @Sendable () async throws -> IPadScreenSnapshot
    private let planHandler: @Sendable (IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot
    private(set) var receivedTargetDate: String?

    init(
        list: @escaping @Sendable () async throws -> IPadScreenSnapshot,
        plan: @escaping @Sendable (IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot = { _ in
            throw IPadE32CalendarServiceError.unreadableResponse
        }
    ) {
        self.listHandler = list
        self.planHandler = plan
    }

    func loadCalendar() async throws -> IPadScreenSnapshot {
        try await listHandler()
    }

    func plan(_ request: IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot {
        receivedTargetDate = request.targetDate
        return try await planHandler(request)
    }
}
