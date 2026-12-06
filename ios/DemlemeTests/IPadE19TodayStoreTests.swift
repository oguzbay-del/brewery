import Testing
@testable import Demleme

@MainActor
struct IPadE19TodayStoreTests {
    @Test
    func loadSetsLoadedState() async {
        let snapshot = IPadScreenSnapshot(sections: [
            IPadScreenSection(title: "Brew days", records: [
                IPadScreenRecord(id: "1", title: "IPA brew", summary: "Today", fields: [])
            ])
        ])
        let service = FakeIPadE19TodayService(snapshot: snapshot)
        let store = IPadE19TodayStore(service: service)

        await store.load()

        guard case .loaded(let loaded) = store.phase else {
            Issue.record("expected loaded, got \(store.phase)")
            return
        }
        #expect(loaded.sections.count == 1)
        #expect(loaded.sections.first?.records.count == 1)
    }

    @Test
    func loadSetsEmptyStateWhenAllSectionsAreEmpty() async {
        let snapshot = IPadScreenSnapshot(sections: [
            IPadScreenSection(title: "Brew days", records: []),
            IPadScreenSection(title: "Active batches", records: []),
            IPadScreenSection(title: "Due tasks", records: []),
            IPadScreenSection(title: "Unread notifications", records: [])
        ])
        let service = FakeIPadE19TodayService(snapshot: snapshot)
        let store = IPadE19TodayStore(service: service)

        await store.load()

        guard case .empty = store.phase else {
            Issue.record("expected empty, got \(store.phase)")
            return
        }
    }

    @Test
    func loadSetsFailedStateOnError() async {
        let service = FakeIPadE19TodayService(error: IPadE19TodayServiceError.unreadableResponse)
        let store = IPadE19TodayStore(service: service)

        await store.load()

        guard case .failed = store.phase else {
            Issue.record("expected failed, got \(store.phase)")
            return
        }
    }

    @Test
    func loadSetsFailedStateWithNoWorkspace() async {
        let service = FakeIPadE19TodayService(error: IPadE19TodayServiceError.noWorkspace)
        let store = IPadE19TodayStore(service: service)

        await store.load()

        guard case .failed(let failure) = store.phase else {
            Issue.record("expected failed, got \(store.phase)")
            return
        }
        #expect(failure == .noWorkspace)
    }
}

private final class FakeIPadE19TodayService: IPadE19TodayService, @unchecked Sendable {
    private let snapshot: IPadScreenSnapshot?
    private let error: (any Error)?

    init(snapshot: IPadScreenSnapshot) {
        self.snapshot = snapshot
        self.error = nil
    }

    init(error: any Error) {
        self.snapshot = nil
        self.error = error
    }

    func today() async throws -> IPadScreenSnapshot {
        if let error {
            throw error
        }
        guard let snapshot else {
            throw IPadE19TodayServiceError.unreadableResponse
        }
        return snapshot
    }
}
