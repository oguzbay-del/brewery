import XCTest

final class IPhoneDeliveryUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone, "iPhone only")
    }

    @MainActor
    func testCompactReadOnlyRouteSupportsDynamicTypeAndAccessibility() throws {
        let app = XCUIApplication()
        app.launchArguments += [
            "-PhoneDeliveryPreview",
            "-AppleLanguages", "(en)",
            "-AppleLocale", "en_US",
            "-UIPreferredContentSizeCategoryName",
            "UICTContentSizeCategoryAccessibilityExtraExtraLarge",
        ]
        app.launch()

        let screen = app.descendants(matching: .any)["phone.e27.pane-fp"]
        XCTAssertTrue(screen.waitForExistence(timeout: 5))
        let row = app.descendants(matching: .any)["phone.e27.row.profile-1"]
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        XCTAssertTrue(row.staticTexts["Classic Ale"].exists)

        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = "iphone-e27-accessibility5"
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
