import XCTest

/// iPhone navigation acceptance for E60. The iPad-specific shell stays covered by its own tests.
final class IPhoneNavigationUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = true
    }

    @MainActor
    private func requirePhone() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone, "iPhone only")
    }

    @MainActor
    private func launch(modules: String, largeText: Bool = false) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        if largeText {
            app.launchArguments += [
                "-UIPreferredContentSizeCategoryName",
                "UICTContentSizeCategoryAccessibilityXL",
            ]
        }
        app.launchEnvironment["GRISTORA_UITEST_MODULES"] = modules
        app.launch()
        return app
    }

    @MainActor
    private func attach(_ name: String, from app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    @MainActor
    private func verifyCompactNavigation(
        _ app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) throws {
        XCTAssertTrue(app.tabBars.firstMatch.waitForExistence(timeout: 5), file: file, line: line)
        XCTAssertTrue(app.tabBars.buttons["Home"].exists, file: file, line: line)
        XCTAssertTrue(app.tabBars.buttons["Recipes"].exists, file: file, line: line)
        XCTAssertTrue(app.tabBars.buttons["Batches"].exists, file: file, line: line)
        XCTAssertFalse(app.tabBars.buttons["Kegs"].exists, file: file, line: line)
        try app.performAccessibilityAudit()
    }

    @MainActor
    func testModuleVisibilityKeepsCompactNavigationAccessible() throws {
        try requirePhone()
        let app = launch(modules: "core:on,production:off")
        try verifyCompactNavigation(app)
        attach("iphone-e60-standard-text", from: app)
    }

    @MainActor
    func testModuleVisibilitySupportsLargeDynamicType() throws {
        try requirePhone()
        let app = launch(modules: "core:on,production:off", largeText: true)
        try verifyCompactNavigation(app)
        attach("iphone-e60-accessibility-xl", from: app)
    }
}

/// E61 notification inbox on the iPhone with fixture data: list, empty and error.
extension IPhoneNavigationUITests {
    @MainActor
    private func verifyNotifications(state: String, text: String) throws {
        try requirePhone()
        let app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["GRISTORA_UITEST_MODULES"] = "core:on,production:off"
        app.launchEnvironment["GRISTORA_UITEST_SCREEN"] = "e61"
        app.launchEnvironment["GRISTORA_UITEST_STATE"] = state
        app.launch()
        XCTAssertTrue(app.staticTexts[text].waitForExistence(timeout: 5), app.debugDescription)
        try app.performAccessibilityAudit()
        attach("iphone-e61-\(state)", from: app)
    }

    @MainActor
    func testNotificationList() throws {
        try verifyNotifications(state: "list", text: "Fermentation temperature is high")
    }

    @MainActor
    func testNotificationEmptyState() throws {
        try verifyNotifications(state: "empty", text: "No notifications")
    }

    @MainActor
    func testNotificationErrorState() throws {
        try verifyNotifications(state: "error", text: "The list could not be loaded.")
    }
}
