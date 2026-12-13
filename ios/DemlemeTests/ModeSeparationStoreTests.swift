@testable import Demleme
import Foundation
import Testing

@MainActor
struct ModeSeparationStoreTests {
    @Test func loadPublishesReadySnapshot() async {
        let snapshot = ModeSeparationSnapshot(
            currentMode: .home,
            homeFeatures: [ModeFeature(id: "yeast", name: "Yeast", detail: "", access: .on)],
            breweryFeatures: [ModeFeature(id: "production", name: "Production", detail: "", access: .off)]
        )
        let store = ModeSeparationStore(service: ModeStubService(behavior: .success(snapshot)))

        await store.load()

        #expect(store.snapshot == snapshot)
    }

    @Test func loadMapsEmptyModulesToEmptyState() async {
        let snapshot = ModeSeparationSnapshot(currentMode: .home, homeFeatures: [], breweryFeatures: [])
        let store = ModeSeparationStore(service: ModeStubService(behavior: .success(snapshot)))

        await store.load()

        #expect(store.isEmptyState)
    }

    @Test func loadMapsServiceErrorToFailedWithRequestID() async {
        let store = ModeSeparationStore(
            service: ModeStubService(behavior: .failure(.request(requestID: "req-1")))
        )

        await store.load()

        #expect(store.isFailedState)
        #expect(store.failedRequestID == "req-1")
    }
}

@MainActor
private extension ModeSeparationStore {
    var isEmptyState: Bool {
        if case .empty = phase {
            return true
        }
        return false
    }

    var isFailedState: Bool {
        if case .failed = phase {
            return true
        }
        return false
    }

    var failedRequestID: String? {
        if case let .failed(requestID) = phase {
            return requestID
        }
        return nil
    }
}

private enum ModeStubBehavior: Sendable {
    case success(ModeSeparationSnapshot)
    case failure(ModeSeparationServiceError)
}

private struct ModeStubService: ModeSeparationService {
    let behavior: ModeStubBehavior

    func modules() async throws -> ModeSeparationSnapshot {
        switch behavior {
        case let .success(snapshot): return snapshot
        case let .failure(error): throw error
        }
    }
}
