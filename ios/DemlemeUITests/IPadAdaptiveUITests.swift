import XCTest

@MainActor
func settingsNavigationItem(in app: XCUIApplication) -> XCUIElement {
    let identifiedItems = app.buttons.matching(identifier: "shell.tab.settings")
    if identifiedItems.firstMatch.waitForExistence(timeout: 2) {
        for item in identifiedItems.allElementsBoundByIndex where item.isHittable {
            return item
        }
    }
    let fallbacks = [app.cells["Settings"], app.buttons["Settings"], app.tabBars.buttons["Settings"]]
    for candidate in fallbacks {
        if candidate.waitForExistence(timeout: 2), candidate.isHittable {
            return candidate
        }
    }
    return identifiedItems.firstMatch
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
            "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL",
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
