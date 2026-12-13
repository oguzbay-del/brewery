@testable import Demleme
import Testing

private struct StubLotTraceabilityService: LotTraceabilityService {
    let result: LotTraceabilityResult

    func trace(lotID _: String) async throws -> LotTraceabilityResult {
        result
    }
}

private struct ForbiddenLotTraceabilityService: LotTraceabilityService {
    func trace(lotID _: String) async throws -> LotTraceabilityResult {
        throw APIError.problem(code: "forbidden", status: 403, requestId: "req-403", title: nil)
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

    @Test func runTraceabilityProvidesReady() async {
        let result = LotTraceabilityResult(
            movements: [
                LotMovement(
                    id: "mv-1",
                    kind: "intake",
                    quantity: 25,
                    unit: "kg",
                    occurredAt: nil,
                    note: nil
                ),
            ],
            containers: [
                LotContainer(id: "ct-1", code: "KEG-001", status: "filled", location: nil),
            ]
        )
        let store = ProductScreenStore<LotTraceabilityResult>()
        await store.runTraceability(
            service: StubLotTraceabilityService(result: result),
            lotID: "lot-1"
        )
        #expect(store.phase == .ready(result))
    }

    @Test func runTraceabilityMapsForbidden() async {
        let store = ProductScreenStore<LotTraceabilityResult>()
        await store.runTraceability(service: ForbiddenLotTraceabilityService(), lotID: "lot-1")
        #expect(store.phase == .permissionDenied)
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
}
