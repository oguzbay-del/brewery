import XCTest

@MainActor
func settingsNavigationItem(in app: XCUIApplication) -> XCUIElement {
    let nextPage = app.buttons["Next Page"]
    if nextPage.waitForExistence(timeout: 2), nextPage.isHittable {
        nextPage.tap()
    }

    if let identified = identifiedSettingsItem(in: app) {
        return identified
    }

    openSidebar(in: app)
    let fallbacks = [app.cells["Settings"], app.buttons["Settings"], app.tabBars.buttons["Settings"]]
    if let item = fallbacks.first(where: { $0.waitForExistence(timeout: 5) && $0.isHittable }) {
        return item
    }
    return identifiedSettingsItem(in: app)
        ?? app.buttons.matching(identifier: "shell.tab.settings").firstMatch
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
    }
    return row
}

@MainActor
private func identifiedSettingsItem(in app: XCUIApplication) -> XCUIElement? {
    let queries = [
        app.cells.matching(identifier: "shell.tab.settings"),
        app.buttons.matching(identifier: "shell.tab.settings"),
    ]
    for query in queries {
        if let item = query.allElementsBoundByIndex.reversed().first(where: { $0.isHittable }) {
            return item
        }
    }
    return nil
}

@MainActor
private func openSidebar(in app: XCUIApplication) {
    let toggles = [
        app.buttons.matching(identifier: "ToggleSideBar").firstMatch,
        app.buttons.matching(identifier: "ToggleSidebar").firstMatch,
        app.buttons["Toggle sidebar"],
    ]
    if let toggle = toggles.first(where: { $0.exists && $0.isHittable }) {
        toggle.tap()
    }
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
        let title = app.staticTexts["app.title"]
        XCTAssertTrue(title.waitForExistence(timeout: 5), app.debugDescription)
        assertAccessibleControls(in: app)

        let tab = settingsNavigationItem(in: app)
        XCTAssertTrue(tab.waitForExistence(timeout: 5), app.debugDescription)
        XCTAssertTrue(tab.isHittable, app.debugDescription)
        tab.tap()
        let row = moduleNavigationRow(in: app)
        XCTAssertTrue(row.waitForExistence(timeout: 5), app.debugDescription)
        row.tap()

        let detail = app.descendants(matching: .any)["module.detail"]
        XCTAssertTrue(detail.waitForExistence(timeout: 5), app.debugDescription)
        let selectedDetail = detail.label
        XCTAssertFalse(selectedDetail.isEmpty)
        add(attachment(named: "adaptive-\(orientation.rawValue)", from: app))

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

    @MainActor
    private func assertAccessibleControls(in app: XCUIApplication) {
        let window = app.windows.firstMatch.frame
        let controls = [
            app.staticTexts["app.title"],
            app.textFields["scan.code_field"],
            app.buttons["scan.resolve"],
            app.buttons["scan.batch_open"],
        ]
        for control in controls {
            XCTAssertTrue(control.waitForExistence(timeout: 5), control.debugDescription)
            XCTAssertGreaterThanOrEqual(control.frame.height, 44)
            XCTAssertTrue(window.contains(control.frame), "\(control.identifier) is outside the window")
        }
    }

    @MainActor
    private func attachment(named name: String, from app: XCUIApplication) -> XCTAttachment {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        return attachment
    }
}
