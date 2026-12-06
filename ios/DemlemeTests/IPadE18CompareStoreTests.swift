import Testing
@testable import Demleme

@MainActor
struct IPadE18CompareStoreTests {
    @Test
    func loadPublishesSnapshot() async {
        let expected = IPadCompareSnapshot(
            fromVersion: "v1",
            toVersion: "v2",
            fields: [
                IPadCompareField(
                    id: "og",
                    label: "OG",
                    fromValue: "1.050",
                    toValue: "1.052",
                    isChanged: true
                )
            ]
        )
        let store = IPadE18CompareStore(
            service: FakeCompareService(snapshot: expected)
        )
        await store.load(fromVersionID: "v1", toVersionID: "v2")
        guard case let .loaded(value) = store.phase else {
            Issue.record("expected the loaded phase")
            return
        }
        #expect(value == expected)
    }

    @Test
    func loadReportsEmpty() async {
        let empty = IPadCompareSnapshot(
            fromVersion: "v1",
            toVersion: "v2",
            fields: []
        )
        let store = IPadE18CompareStore(
            service: FakeCompareService(snapshot: empty)
        )
        await store.load(fromVersionID: "v1", toVersionID: "v2")
        guard case .empty = store.phase else {
            Issue.record("expected the empty phase")
            return
        }
    }

    @Test
    func loadReportsFailure() async {
        let store = IPadE18CompareStore(
            service: FakeCompareService(error: .unavailable)
        )
        await store.load(fromVersionID: "v1", toVersionID: "v2")
        guard case .failed = store.phase else {
            Issue.record("expected the failed phase")
            return
        }
    }
}

private enum FakeCompareError: Error, Sendable {
    case unavailable
}

private struct FakeCompareService: IPadE18CompareService {
    private let snapshot: IPadCompareSnapshot?
    private let error: FakeCompareError?

    init(snapshot: IPadCompareSnapshot) {
        self.snapshot = snapshot
        self.error = nil
    }

    init(error: FakeCompareError) {
        self.snapshot = nil
        self.error = error
    }

    func compare(
        fromVersionID: String,
        toVersionID: String
    ) async throws -> IPadCompareSnapshot {
        if let error {
            throw error
        }
        guard let snapshot else {
            throw FakeCompareError.unavailable
        }
        return snapshot
    }
}
