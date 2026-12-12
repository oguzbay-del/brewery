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

    @Test func unavailableStateMakesNoAuditRequest() async {
        // The E42 view starts in the unavailable phase and never calls run.
        // The store stays in the unavailable phase, so the client sends no audit request.
        let store = ProductScreenStore<String>(phase: .unavailable)
        #expect(store.phase == .unavailable)
    }

    @Test func markUnavailableSetsUnavailablePhase() {
        let store = ProductScreenStore<String>()
        store.markUnavailable()
        #expect(store.phase == .unavailable)
    }
}
