@testable import Demleme
import Testing

@MainActor
struct ProductScreenStoreTests {
    @Test func runProvidesLoadingThenReady() async {
        let store = ProductScreenStore<String>()
        await store.run { "server-result" }
        #expect(store.phase == .ready("server-result"))
    }

    @Test func runMapsPermissionFailure() async {
        let store = ProductScreenStore<String>()
        await store.run {
            throw APIError.problem(code: "forbidden", status: 403, requestId: "req-403", title: nil)
        }
        #expect(store.phase == .permissionDenied)
    }

    @Test func runMapsSignInAndNotFound() async {
        let signIn = ProductScreenStore<String>()
        await signIn.run {
            throw APIError.problem(code: "unauthenticated", status: 401, requestId: nil, title: nil)
        }
        #expect(signIn.phase == .signInRequired)

        let notFound = ProductScreenStore<String>()
        await notFound.run {
            throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
        }
        #expect(notFound.phase == .notFound)
    }

    @Test func runKeepsRequestIDForOtherFailures() async {
        let store = ProductScreenStore<String>()
        await store.run {
            throw APIError.problem(code: "unavailable", status: 503, requestId: "req-503", title: nil)
        }
        #expect(store.phase == .failed(requestID: "req-503"))
    }

    @Test func runProvidesReadyScanTarget() async {
        let store = ProductScreenStore<ScanTarget>()
        await store.run {
            ScanTarget(kind: "batch", code: "B-0002", name: "Pale Ale", stage: "planned")
        }
        #expect(
            store.phase
                == .ready(ScanTarget(kind: "batch", code: "B-0002", name: "Pale Ale", stage: "planned"))
        )
    }

    @Test func runReplacesThePreviousScanTarget() async {
        let store = ProductScreenStore<ScanTarget>()
        await store.run {
            ScanTarget(kind: "batch", code: "B-0001", name: nil, stage: nil)
        }
        await store.run {
            ScanTarget(kind: "batch", code: "B-0002", name: "Pale Ale", stage: "planned")
        }
        #expect(
            store.phase
                == .ready(ScanTarget(kind: "batch", code: "B-0002", name: "Pale Ale", stage: "planned"))
        )
    }

    @Test func runMapsScanTargetNotFound() async {
        let store = ProductScreenStore<ScanTarget>()
        await store.run {
            throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
        }
        #expect(store.phase == .notFound)
    }

    @Test func markUnavailableSetsUnavailablePhase() {
        let store = ProductScreenStore<String>()
        store.markUnavailable()
        #expect(store.phase == .unavailable)
    }
}
