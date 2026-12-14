@testable import Demleme
import XCTest

@MainActor
final class IPadE38StyleGuideStoreTests: XCTestCase {
    func testBeginPickLoadsStyleGuides() async {
        let service = StubIPadE38StyleGuideService()
        service.styleGuidesResult = .success([
            IPadStyleGuideSummary(id: "bjcp", title: "BJCP 2021", detail: "2021"),
            IPadStyleGuideSummary(id: "ba", title: "BA 2024", detail: nil),
        ])
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await store.beginPick(side: .left)

        guard case let .guides(guides) = store.phase else {
            return XCTFail("Expected guides phase")
        }
        XCTAssertEqual(guides.map(\.id), ["bjcp", "ba"])
        XCTAssertEqual(service.styleGuidesCallCount, 1)
        XCTAssertEqual(store.pendingSide, .left)
    }

    func testBeginPickShowsEmptyWhenThereAreNoGuides() async {
        let service = StubIPadE38StyleGuideService()
        service.styleGuidesResult = .success([])
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await store.beginPick(side: .right)

        guard case let .guides(guides) = store.phase else {
            return XCTFail("Expected guides phase")
        }
        XCTAssertTrue(guides.isEmpty)
    }

    func testBeginPickShowsPermissionWhenThereIsNoWorkspace() async {
        let service = StubIPadE38StyleGuideService()
        service.styleGuidesResult = .failure(IPadE38StyleGuideServiceError.noWorkspace)
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await store.beginPick(side: .left)

        guard case let .permission(failure) = store.phase else {
            return XCTFail("Expected permission phase")
        }
        XCTAssertEqual(failure, .noWorkspace)
    }

    func testOpenGuideLoadsDetail() async {
        let service = StubIPadE38StyleGuideService()
        service.styleGuideResult = .success(
            IPadStyleGuideDetail(id: "bjcp", title: "BJCP 2021", styles: [])
        )
        service.stylesResult = .success([])
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await store.openGuide(summary(id: "bjcp", title: "BJCP 2021"))

        guard case let .guide(detail) = store.phase else {
            return XCTFail("Expected guide phase")
        }
        XCTAssertEqual(detail.id, "bjcp")
        XCTAssertEqual(detail.title, "BJCP 2021")
        XCTAssertEqual(service.styleGuideCallCount, 1)
    }

    func testOpenGuideLoadsStyles() async {
        let service = StubIPadE38StyleGuideService()
        service.styleGuideResult = .success(
            IPadStyleGuideDetail(id: "bjcp", title: "BJCP 2021", styles: [])
        )
        service.stylesResult = .success([
            IPadStyleSummary(id: "ipa", title: "IPA", category: "Pale Ale"),
        ])
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await store.openGuide(summary(id: "bjcp", title: "BJCP 2021"))

        guard case let .guide(detail) = store.phase else {
            return XCTFail("Expected guide phase")
        }
        XCTAssertEqual(detail.styles.map(\.id), ["ipa"])
        XCTAssertEqual(service.stylesCallCount, 1)
    }

    func testSelectStyleLoadsFitIntoLeftColumn() async {
        let service = StubIPadE38StyleGuideService()
        service.styleFitResult = .success(fit(styleID: "ipa", key: "og", status: .within))
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await pickLeft(store: store, service: service)

        XCTAssertEqual(store.left?.selection.guideID, "bjcp")
        XCTAssertEqual(store.left?.selection.styleID, "ipa")
        XCTAssertEqual(store.left?.fit.styleID, "ipa")
        XCTAssertEqual(service.styleFitCallCount, 1)
        XCTAssertNil(store.right)
        guard case .comparison = store.phase else {
            return XCTFail("Expected comparison phase")
        }
    }

    func testSelectStyleLoadsFitIntoRightColumn() async {
        let service = StubIPadE38StyleGuideService()
        service.styleGuideResult = .success(
            IPadStyleGuideDetail(id: "ba", title: "BA 2024", styles: [])
        )
        service.styleFitResult = .success(fit(styleID: "asa", key: "og", status: .above))
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await store.beginPick(side: .right)
        await store.openGuide(summary(id: "ba", title: "BA 2024"))
        await store.selectStyle(
            IPadStyleSummary(id: "asa", title: "American Pale Ale", category: nil)
        )

        XCTAssertEqual(store.right?.selection.guideID, "ba")
        XCTAssertEqual(store.right?.fit.metrics.first?.status, .above)
        XCTAssertNil(store.left)
    }

    func testRetryRepeatsTheFailedCompare() async {
        let service = StubIPadE38StyleGuideService()
        service.styleFitResult = .failure(IPadE38StyleGuideServiceError.unreadableResponse)
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await pickLeft(store: store, service: service)

        XCTAssertEqual(service.styleFitCallCount, 1)
        XCTAssertNil(store.left)
        guard case .failed = store.phase else {
            return XCTFail("Expected failed phase")
        }

        service.styleFitResult = .success(fit(styleID: "ipa", key: "og", status: .within))
        await store.retryLastAction()

        XCTAssertEqual(service.styleFitCallCount, 2)
        XCTAssertEqual(store.left?.selection.styleID, "ipa")
        guard case .comparison = store.phase else {
            return XCTFail("Expected comparison phase after retry")
        }
    }

    func testClearRemovesOneColumn() async {
        let service = StubIPadE38StyleGuideService()
        service.styleFitResult = .success(fit(styleID: "ipa", key: "og", status: .within))
        let store = IPadE38StyleGuideStore(service: service, recipeID: "recipe-1")

        await pickLeft(store: store, service: service)
        XCTAssertNotNil(store.left)

        store.clear(side: .left)

        XCTAssertNil(store.left)
        guard case .comparison = store.phase else {
            return XCTFail("Expected comparison phase")
        }
    }
}

private extension IPadE38StyleGuideStoreTests {
    func summary(id: String, title: String) -> IPadStyleGuideSummary {
        IPadStyleGuideSummary(id: id, title: title, detail: nil)
    }

    func fit(styleID: String, key: String, status: IPadStyleFitStatus) -> IPadStyleFit {
        IPadStyleFit(
            styleID: styleID,
            recipeVersionID: "v1",
            metrics: [
                IPadStyleFitMetric(
                    key: key,
                    value: 1.06,
                    min: 1.05,
                    max: 1.07,
                    status: status
                ),
            ],
            withinCount: status == .within ? 1 : 0
        )
    }

    func pickLeft(store: IPadE38StyleGuideStore, service: StubIPadE38StyleGuideService) async {
        service.styleGuideResult = .success(
            IPadStyleGuideDetail(id: "bjcp", title: "BJCP 2021", styles: [])
        )
        await store.beginPick(side: .left)
        await store.openGuide(summary(id: "bjcp", title: "BJCP 2021"))
        await store.selectStyle(IPadStyleSummary(id: "ipa", title: "IPA", category: "Pale Ale"))
    }
}

private final class StubIPadE38StyleGuideService: IPadE38StyleGuideService, @unchecked Sendable {
    var styleGuidesResult: Result<[IPadStyleGuideSummary], Error> = .success([])
    var styleGuideResult: Result<IPadStyleGuideDetail, Error> = .success(
        IPadStyleGuideDetail(id: "", title: "", styles: [])
    )
    var stylesResult: Result<[IPadStyleSummary], Error> = .success([])
    var styleFitResult: Result<IPadStyleFit, Error> = .success(
        IPadStyleFit(styleID: "", recipeVersionID: "", metrics: [], withinCount: 0)
    )

    private(set) var styleGuidesCallCount = 0
    private(set) var styleGuideCallCount = 0
    private(set) var stylesCallCount = 0
    private(set) var styleFitCallCount = 0

    func styleGuides() async throws -> [IPadStyleGuideSummary] {
        styleGuidesCallCount += 1
        return try styleGuidesResult.get()
    }

    func styleGuide(id: String) async throws -> IPadStyleGuideDetail {
        styleGuideCallCount += 1
        return try styleGuideResult.get()
    }

    func styles(guideID: String) async throws -> [IPadStyleSummary] {
        stylesCallCount += 1
        return try stylesResult.get()
    }

    func styleFit(recipeID: String, styleID: String) async throws -> IPadStyleFit {
        styleFitCallCount += 1
        return try styleFitResult.get()
    }
}
