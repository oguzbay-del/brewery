import XCTest

/// The DEBUG host runs real adaptive checks without taking #803/#806 production navigation.
final class IPadE01E10AdaptiveUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad only")
    }

    @MainActor
    override func tearDown() async throws {
        XCUIDevice.shared.orientation = .portrait
    }

    @MainActor
    func testAllScreensStayVisibleThroughPortraitAndLandscape() throws {
        let app = XCUIApplication()
        app.launchArguments += [
            "-AppleLanguages", "(en)",
            "-AppleLocale", "en_US",
            "-AppleInterfaceStyle", "Dark",
            "-IPadE01E10",
        ]
        XCUIDevice.shared.orientation = .landscapeLeft
        app.launch()

        for key in ["e01", "e02", "e03", "e04", "e05", "e06", "e07", "e08", "e09", "e10"] {
            let row = app.descendants(matching: .any)["ipad.screen.\(key)"]
            XCTAssertTrue(row.waitForExistence(timeout: 5), "Missing \(key)")
            row.tap()
            XCTAssertTrue(
                app.descendants(matching: .any)["ipad.package.inspector_toggle"]
                    .waitForExistence(timeout: 5)
            )
        }

        for orientation in [UIDeviceOrientation.portrait, .landscapeRight] {
            XCUIDevice.shared.orientation = orientation
            XCTAssertTrue(app.descendants(matching: .any)["ipad.package.inspector_toggle"].exists)
            XCTAssertTrue(app.descendants(matching: .any)["ipad.package.gap.e10"].exists)
        }
        try app.performAccessibilityAudit()
    }

    @MainActor
    func testPackageHasNoInteractiveOverlapAtLargestDynamicType() throws {
        let app = XCUIApplication()
        app.launchArguments += [
            "-AppleLanguages", "(tr)", "-AppleLocale", "tr_TR",
            "-AppleInterfaceStyle", "Light",
            "-IPadE01E10",
            "-UIPreferredContentSizeCategoryName",
            "UICTContentSizeCategoryAccessibilityExtraExtraExtraLarge",
        ]
        app.launch()

        let controls = app.descendants(matching: .button).allElementsBoundByIndex
        for control in controls where control.isHittable {
            XCTAssertFalse(control.frame.isEmpty)
            XCTAssertGreaterThanOrEqual(control.frame.height, 44)
            for other in controls where other != control && other.isHittable {
                XCTAssertFalse(
                    control.frame.intersects(other.frame),
                    "Interactive controls overlap: \(control.identifier), \(other.identifier)"
                )
            }
        }
    }
}
