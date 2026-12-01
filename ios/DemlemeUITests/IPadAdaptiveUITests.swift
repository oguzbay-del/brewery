import XCTest

@MainActor
func settingsNavigationItem(in app: XCUIApplication) -> XCUIElement {
    func candidates() -> [XCUIElement] {
        [
            app.cells.matching(identifier: "shell.tab.settings").firstMatch,
            app.buttons.matching(identifier: "shell.tab.settings").firstMatch,
            app.cells["Settings"],
            app.buttons["Settings"],
            app.tabBars.buttons["Settings"],
        ]
    }

    for candidate in candidates() {
        if candidate.exists, candidate.isHittable {
            return candidate
        }
    }

    let sidebarToggles = [
        app.buttons.matching(identifier: "ToggleSideBar").firstMatch,
        app.buttons.matching(identifier: "ToggleSidebar").firstMatch,
        app.buttons["Toggle sidebar"],
    ]
    if let toggle = sidebarToggles.first(where: { $0.exists && $0.isHittable }) {
        toggle.tap()
    }

    for candidate in candidates() {
        if candidate.waitForExistence(timeout: 5), candidate.isHittable {
            return candidate
        }
    }
    return candidates()[0]
}

/// iPad only. Run on an iPad simulator; the tests skip on an iPhone.
final class IPadAdaptiveUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad only")
    }

    @MainActor
    override func tearDown() async throws {
        XCUIDevice.shared.orientation = .portrait
    }

    @MainActor
    func testSelectionAndTabSurviveRotation() throws {
        assertSelectionSurvivesRotation(startingAt: .landscapeLeft)
    }

    @MainActor
    func testPortraitSelectionAndTabSurviveRotation() throws {
        assertSelectionSurvivesRotation(startingAt: .portrait)
    }

    @MainActor
    private func assertSelectionSurvivesRotation(startingAt orientation: UIDeviceOrientation) {
        let app = XCUIApplication()
        app.launchArguments += [
            "-AppleLanguages", "(en)",
            "-AppleLocale", "en_US",
            "-ApplePersistenceIgnoreState", "YES",
            "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityExtraExtraExtraLarge",
        ]
        app.launchEnvironment["GRISTORA_UITEST_MODULES"] = "core:on,production:on"
        app.launch()
        defer { app.terminate() }
        XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5), app.debugDescription)
        XCUIDevice.shared.orientation = orientation
        XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5), app.debugDescription)

        let tab = settingsNavigationItem(in: app)
        XCTAssertTrue(tab.waitForExistence(timeout: 5), app.debugDescription)
        XCTAssertTrue(tab.isHittable, app.debugDescription)
        tab.tap()
        let row = app.descendants(matching: .any)["module.row.production"]
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        row.tap()
        let detail = app.descendants(matching: .any)["module.detail"]
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        let selectedDetail = detail.label
        XCTAssertFalse(selectedDetail.isEmpty)

        for nextOrientation in [UIDeviceOrientation.landscapeLeft, .portrait, .landscapeRight, .portrait] {
            XCUIDevice.shared.orientation = nextOrientation
            XCTAssertTrue(
                detail.waitForExistence(timeout: 5),
                "The selection is lost after rotation to \(nextOrientation.rawValue)"
            )
            XCTAssertEqual(detail.label, selectedDetail)
            XCTAssertFalse(app.descendants(matching: .any)["module.detail.empty"].exists)
        }
    }
}
