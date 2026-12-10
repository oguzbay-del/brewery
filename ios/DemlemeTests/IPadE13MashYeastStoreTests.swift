@testable import Demleme
import Testing

@MainActor
struct IPadE13MashYeastStoreTests {
    @Test func loadsSnapshot() async {
        let snapshot = IPadScreenSnapshot(sections: [
            IPadScreenSection(title: "Steps", records: [
                IPadScreenRecord(id: "s1", title: "Mash in", summary: nil, fields: [
                    IPadRecordField(label: "Temperature", value: "65"),
                ]),
            ]),
        ])
        let store = IPadE13MashYeastStore(service: FakeService(outcome: .success(snapshot)))
        await store.load()
        #expect(store.phase == .loaded(snapshot))
    }

    @Test func emptyWhenServerHasNoData() async {
        let store = IPadE13MashYeastStore(
            service: FakeService(outcome: .success(IPadScreenSnapshot(sections: [])))
        )
        await store.load()
        #expect(store.phase == .empty)
    }

    @Test func errorWhenRequestFails() async {
        let store = IPadE13MashYeastStore(
            service: FakeService(outcome: .failure(.noWorkspace))
        )
        await store.load()
        #expect(store.phase == .error(.noWorkspace))
    }
}

private struct FakeService: IPadE13MashYeastService {
    enum Outcome: Sendable {
        case success(IPadScreenSnapshot)
        case failure(IPadE13MashYeastServiceError)
    }

    let outcome: Outcome

    func overview() async throws -> IPadScreenSnapshot {
        switch outcome {
        case let .success(snapshot): return snapshot
        case let .failure(error): throw error
        }
    }
}
