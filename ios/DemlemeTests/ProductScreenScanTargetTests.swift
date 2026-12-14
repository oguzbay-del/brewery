@testable import Demleme
import Testing

@MainActor
struct ProductScreenScanTargetTests {
    @Test func runProvidesReadyScanTarget() async {
        let store = ProductScreenStore<ScanTarget>()
        let target = ScanTarget(kind: "container", code: "KEG-0001", name: "Keg 30 L", stage: "clean")
        await store.run { target }
        #expect(store.phase == .ready(target))
    }

    @Test func runMapsScanTargetNotFound() async {
        let store = ProductScreenStore<ScanTarget>()
        await store.run {
            throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
        }
        #expect(store.phase == .notFound)
    }
}
