@testable import Demleme
import Foundation
import OpenAPIRuntime
import Testing

private struct StubBatchStartService: BatchStartService {
    let result: BatchStartResult

    func start(_: BatchStartRequest) async throws -> BatchStartResult {
        result
    }
}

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

    @Test func dailyTankRoundStartsUnavailableWithoutRequest() {
        let store = ProductScreenStore<String>(phase: .unavailable)
        #expect(store.phase == .unavailable)
    }

    @Test func runKeepsServerScaleValues() async {
        // The server already scaled the recipe (factor 2). The store must keep the
        // server amounts as-is and must not multiply them again on the client.
        let store = ProductScreenStore<RecipeScaleResult>()
        let result = RecipeScaleResult(
            batchVolumeL: 40,
            boilVolumeL: 50,
            factor: 2,
            lines: [
                ScaledLine(
                    id: "hops-0",
                    group: "hops",
                    name: "Cascade",
                    amount: 0.06,
                    unit: "kg"
                ),
            ],
            engineSummary: nil
        )
        await store.run { result }
        #expect(store.phase == .ready(result))
        if case let .ready(value) = store.phase {
            #expect(value.lines.first?.amount == 0.06)
        }
    }

    @Test func markUnavailableSetsUnavailablePhase() {
        let store = ProductScreenStore<String>()
        store.markUnavailable()
        #expect(store.phase == .unavailable)
    }

    @Test func batchStartSuccessBecomesReady() async {
        let result = BatchStartResult(
            id: "0192f1c0-7a3b-7000-8000-00000000000e",
            code: "B-0002",
            name: "Pale Ale",
            stage: "planned",
            targetVolumeL: 20
        )
        let service = StubBatchStartService(result: result)
        let store = ProductScreenStore<BatchStartResult>()
        await store.run {
            try await service.start(
                BatchStartRequest(recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d")
            )
        }
        #expect(store.phase == .ready(result))
        #expect(store.failureKind == nil)
    }

    @Test func batchStartValidationErrorKeepsRequestID() async {
        let store = ProductScreenStore<BatchStartResult>()
        await store.run {
            throw APIError.problem(
                code: "validation_failed",
                status: 422,
                requestId: "req-422",
                title: nil
            )
        }
        #expect(store.phase == .failed(requestID: "req-422"))
        #expect(store.failureKind == .validation)
    }

    @Test func batchStartOfflineErrorBecomesFailedWithoutRequestID() async {
        let store = ProductScreenStore<BatchStartResult>()
        await store.run {
            throw URLError(.notConnectedToInternet)
        }
        #expect(store.phase == .failed(requestID: nil))
        #expect(store.failureKind == .offline)
    }

    @Test func batchStartOfflineErrorInsideClientErrorBecomesOffline() async {
        let store = ProductScreenStore<BatchStartResult>()
        await store.run {
            throw ClientError(
                operationID: "batch_create",
                operationInput: (),
                baseURL: URL(string: "https://api.example.test") ?? URL(fileURLWithPath: "/"),
                causeDescription: "transport failure",
                underlyingError: URLError(.notConnectedToInternet)
            )
        }
        #expect(store.phase == .failed(requestID: nil))
        #expect(store.failureKind == .offline)
    }
}
