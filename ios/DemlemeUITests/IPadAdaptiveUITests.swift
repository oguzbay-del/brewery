import XCTest

@MainActor
func settingsNavigationItem(in app: XCUIApplication) -> XCUIElement {
    let nextPage = app.buttons["Next Page"]
    if nextPage.waitForExistence(timeout: 2), nextPage.isHittable {
        nextPage.tap()
    }

    func identifiedItem() -> XCUIElement? {
        let queries = [
            app.cells.matching(identifier: "shell.tab.settings"),
            app.buttons.matching(identifier: "shell.tab.settings"),
        ]
        for query in queries {
            for item in query.allElementsBoundByIndex.reversed() where item.isHittable {
                return item
            }
        }
        return nil
    }

    if let item = identifiedItem() {
        return item
    }

    let sidebarToggles = [
        app.buttons.matching(identifier: "ToggleSideBar").firstMatch,
        app.buttons.matching(identifier: "ToggleSidebar").firstMatch,
        app.buttons["Toggle sidebar"],
    ]
    if let toggle = sidebarToggles.first(where: { $0.exists && $0.isHittable }) {
        toggle.tap()
    }

    let fallbacks = [app.cells["Settings"], app.buttons["Settings"], app.tabBars.buttons["Settings"]]
    for candidate in fallbacks {
        if candidate.waitForExistence(timeout: 5), candidate.isHittable {
            return candidate
        }
    }
    if let item = identifiedItem() {
        return item
    }
    return app.buttons.matching(identifier: "shell.tab.settings").firstMatch
}

@MainActor
func moduleNavigationRow(in app: XCUIApplication) -> XCUIElement {
    let row = app.descendants(matching: .any)["module.row.production"]
    if row.waitForExistence(timeout: 10) {
        return row
    }
    let showSidebar = app.buttons["Show Sidebar"]
    if showSidebar.waitForExistence(timeout: 2), showSidebar.isHittable {
        showSidebar.tap()
    } else if let toggle = app.navigationBars["Modules"].buttons.allElementsBoundByIndex
        .first(where: { $0.isHittable }) {
        toggle.tap()
    }
    return row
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
        let window = app.windows.firstMatch.frame
        let largeTypeControls = [
            app.staticTexts["app.title"],
            app.textFields["scan.code_field"],
            app.buttons["scan.resolve"],
            app.buttons["scan.batch_open"],
        ]
        for control in largeTypeControls {
            XCTAssertTrue(control.waitForExistence(timeout: 5), control.debugDescription)
            XCTAssertGreaterThanOrEqual(control.frame.height, 44)
            XCTAssertTrue(window.contains(control.frame), "\(control.identifier) is outside the window")
        }

        let tab = settingsNavigationItem(in: app)
        XCTAssertTrue(tab.waitForExistence(timeout: 5), app.debugDescription)
        XCTAssertTrue(tab.isHittable, app.debugDescription)
        tab.tap()
        let row = moduleNavigationRow(in: app)
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        row.tap()
        let detail = app.descendants(matching: .any)["module.detail"]
        XCTAssertTrue(detail.waitForExistence(timeout: 5))
        let selectedDetail = detail.label
        XCTAssertFalse(selectedDetail.isEmpty)
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = "adaptive-selection-\(orientation.rawValue)-accessibility-xxxl"
        attachment.lifetime = .keepAlways
        add(attachment)
        let hierarchy = XCTAttachment(string: app.debugDescription)
        hierarchy.name = "adaptive-hierarchy-\(orientation.rawValue)-accessibility-xxxl"
        hierarchy.lifetime = .keepAlways
        add(hierarchy)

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
