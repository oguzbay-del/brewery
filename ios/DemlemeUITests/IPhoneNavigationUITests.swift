import XCTest

/// Navigation acceptance for E60: compact tabs on the iPhone, and back, sheet and link rules
/// on both devices. The iPad shell stays covered by its own tests.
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
        try app.performAccessibilityAudit { issue in
            // The log names the element; the issue stays a failure.
            print("audit: \(issue.detailedDescription) \(issue.element?.debugDescription ?? "-")")
            return false
        }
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

/// E60 (`pane-gz`): back, sheets and deep links follow one rule. A link opens its screen over
/// the current one with a close button, and the close or back button returns to it.
extension IPhoneNavigationUITests {
    @MainActor
    private func launchOffline() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += [
            "-AppleLanguages", "(en)", "-AppleLocale", "en_US", "-ApplePersistenceIgnoreState", "YES",
        ]
        app.launchEnvironment["GRISTORA_UITEST_MODULES"] = "core:on,production:on"
        app.launchEnvironment["GRISTORA_UITEST_LIVE"] = "offline"
        app.launch()
        XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 10), app.debugDescription)
        return app
    }

    /// Opens `link`, then closes the presented screen with `closeID`. Home must be back.
    @MainActor
    private func verifyLink(_ link: String, closeID: String, name: String) throws {
        let app = launchOffline()
        try app.open(XCTUnwrap(URL(string: link)))
        let close = app.buttons[closeID]
        XCTAssertTrue(close.waitForExistence(timeout: 10), app.debugDescription)
        attach("e60-\(name)", from: app)
        close.tap()
        XCTAssertTrue(close.waitForNonExistence(timeout: 5), app.debugDescription)
        XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5), app.debugDescription)
    }

    @MainActor
    func testDeepLinkOpensTheBrewDayAndCloses() throws {
        try verifyLink(
            "gristora://brew-day/0192f1c0-7a3b-7000-8000-000000000001",
            closeID: "brew_day.close",
            name: "deep-link"
        )
    }

    @MainActor
    func testInvitationLinkOpensASheetAndCloses() throws {
        try verifyLink(
            "https://app.demleme.invalid/invite?token=uitest",
            closeID: "invitation.close",
            name: "sheet"
        )
    }

    @MainActor
    func testBackReturnsFromAPushedScreenOnIPhone() throws {
        try requirePhone()
        let app = launchOffline()
        let more = app.buttons["shell.phone_more"]
        XCTAssertTrue(more.waitForExistence(timeout: 5), app.debugDescription)
        more.tap()
        let back = app.navigationBars.buttons.element(boundBy: 0)
        XCTAssertTrue(app.navigationBars["More"].waitForExistence(timeout: 5), app.debugDescription)
        attach("iphone-e60-pushed", from: app)
        back.tap()
        XCTAssertTrue(more.waitForExistence(timeout: 5), app.debugDescription)
    }

    /// E48: the account screen of the iPhone opens the account deletion (App Store rule 5.1.1).
    @MainActor
    func testAccountDeletionOpensOnIPhone() throws {
        try requirePhone()
        let app = launchOffline()
        let more = app.buttons["shell.phone_more"]
        XCTAssertTrue(more.waitForExistence(timeout: 5), app.debugDescription)
        more.tap()
        let account = app.descendants(matching: .any).matching(identifier: "phone.more.e48").firstMatch
        for _ in 0 ..< 6 where !account.exists || !account.isHittable { app.swipeUp() }
        XCTAssertTrue(account.exists, app.debugDescription)
        account.tap()
        let deletion = app.buttons["phone.account.deletion"]
        XCTAssertTrue(deletion.waitForExistence(timeout: 5), app.debugDescription)
        deletion.tap()
        XCTAssertTrue(app.navigationBars["Delete account"].waitForExistence(timeout: 5), app.debugDescription)
        attach("iphone-e48-deletion", from: app)
    }

    @MainActor
    func testBackReturnsFromAPushedScreenOnIPad() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad only")
        let app = launchOffline()
        let route = app.descendants(matching: .any).matching(identifier: "shell.route.account").firstMatch
        if !route.waitForExistence(timeout: 2) || !route.isHittable {
            let toggle = app.buttons.matching(identifier: "ToggleSidebar").firstMatch
            XCTAssertTrue(toggle.waitForExistence(timeout: 5), app.debugDescription)
            toggle.tap()
        }
        XCTAssertTrue(route.waitForExistence(timeout: 5), app.debugDescription)
        route.tap()
        let deletion = app.buttons["ipad.account.deletion"]
        XCTAssertTrue(deletion.waitForExistence(timeout: 5), app.debugDescription)
        deletion.tap()
        attach("ipad-e60-pushed", from: app)
        XCTAssertTrue(deletion.waitForNonExistence(timeout: 5), app.debugDescription)
        app.navigationBars.buttons.matching(identifier: "BackButton").firstMatch.tap()
        XCTAssertTrue(deletion.waitForExistence(timeout: 5), app.debugDescription)
    }
}
