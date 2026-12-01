import XCTest

/// E21-E30 selector contract. The tests start when #849 wires the standalone screen host.
/// They skip now because App and shared navigation are protected single-writer surfaces.
final class ScreenDeliveryUITests: XCTestCase {
    private static let screenIDs = [
        "ipad.e21.pane-qa", "ipad.e22.pane-cip", "ipad.e23.pane-kg",
        "ipad.e24.pane-sh", "ipad.e25.pane-ym", "ipad.e26.pane-rp",
        "ipad.e27.pane-fp", "ipad.e28.pane-ru", "ipad.e29.pane-eqw",
        "ipad.e30.pane-dv",
    ]

    override func setUpWithError() throws {
        continueAfterFailure = true
    }

    @MainActor
    override func tearDown() async throws {
        XCUIDevice.shared.orientation = .portrait
    }

    @MainActor
    func testIPadMatrixForElevenAndThirteenInch() throws {
        let device = UIDevice.current
        try XCTSkipUnless(device.userInterfaceIdiom == .pad, "iPad only")
        try XCTSkipUnless(
            device.name.contains("11-inch") || device.name.contains("13-inch"),
            "Run on iPad Pro 11-inch or 13-inch"
        )

        for screenID in Self.screenIDs {
            for (orientationName, orientation) in [
                ("portrait", UIDeviceOrientation.portrait),
                ("landscape", UIDeviceOrientation.landscapeLeft),
            ] {
                let app = launch(screenID: screenID, language: "en", appearance: "light")
                XCUIDevice.shared.orientation = orientation
                let root = app.descendants(matching: .any)[screenID]
                try XCTSkipUnless(
                    root.waitForExistence(timeout: 5),
                    "#849 shared host selector is not available for \(screenID)"
                )
                if screenID.contains(".e25.") {
                    XCTAssertFalse(app.buttons["e25.harvest"].exists)
                }
                if screenID.contains(".e26.") {
                    let predicate = NSPredicate(format: "identifier BEGINSWITH %@", "e26.action.")
                    XCTAssertEqual(app.buttons.matching(predicate).count, 0)
                }
                if screenID.contains(".e27.") {
                    XCTAssertFalse(app.buttons["e27.save"].exists)
                    XCTAssertFalse(app.switches["e27.gravity_trigger"].exists)
                }
                assertHittableFramesInsideWindow(app)
                try app.performAccessibilityAudit()
                attach(
                    "\(screenID)-\(device.name)-\(orientationName)-en-light",
                    from: app
                )
                app.terminate()
            }
        }
    }

    @MainActor
    func testLanguageThemeAndDynamicTypeMatrix() throws {
        let device = UIDevice.current
        try XCTSkipUnless(device.userInterfaceIdiom == .pad, "iPad only")

        for screenID in Self.screenIDs {
            for language in ["en", "tr"] {
                for appearance in ["light", "dark"] {
                    let app = launch(
                        screenID: screenID,
                        language: language,
                        appearance: appearance,
                        largeType: true,
                        increasedContrast: true
                    )
                    let root = app.descendants(matching: .any)[screenID]
                    try XCTSkipUnless(
                        root.waitForExistence(timeout: 5),
                        "#849 shared host selector is not available for \(screenID)"
                    )
                    assertHittableFramesInsideWindow(app)
                    try app.performAccessibilityAudit()
                    attach(
                        "\(screenID)-\(language)-\(appearance)-large-type-contrast",
                        from: app
                    )
                    app.terminate()
                }
            }
        }
    }

    @MainActor
    func testSharedIPhoneRegressionScreens() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone, "iPhone only")
        let sharedKeys = [
            "ipad.e25.pane-ym", "ipad.e26.pane-rp", "ipad.e27.pane-fp",
            "ipad.e29.pane-eqw", "ipad.e30.pane-dv",
        ]

        for screenID in sharedKeys {
            let app = launch(screenID: screenID, language: "en", appearance: "light")
            let root = app.descendants(matching: .any)[screenID]
            try XCTSkipUnless(
                root.waitForExistence(timeout: 5),
                "#849 shared host selector is not available for \(screenID)"
            )
            assertHittableFramesInsideWindow(app)
            try app.performAccessibilityAudit()
            attach("\(screenID)-iphone", from: app)
            app.terminate()
        }
    }

    @MainActor
    private func launch(
        screenID: String,
        language: String,
        appearance: String,
        largeType: Bool = false,
        increasedContrast: Bool = false
    ) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages", "(\(language))", "-AppleLocale", "\(language)_US"]
        app.launchArguments += ["-AppleInterfaceStyle", appearance]
        if largeType {
            app.launchArguments += [
                "-UIPreferredContentSizeCategoryName",
                "UICTContentSizeCategoryAccessibilityExtraExtraLarge",
            ]
        }
        if increasedContrast {
            app.launchArguments += ["-UIAccessibilityDarkerSystemColorsEnabled", "1"]
        }
        app.launchEnvironment["GRISTORA_UITEST_SCREEN"] = screenID
        app.launch()
        return app
    }

    @MainActor
    private func assertHittableFramesInsideWindow(
        _ app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let window = app.windows.firstMatch.frame
        for element in app.descendants(matching: .any).allElementsBoundByIndex where element.isHittable {
            XCTAssertTrue(
                window.insetBy(dx: -1, dy: -1).contains(element.frame),
                "\(element.identifier) is outside the window: \(element.frame)",
                file: file,
                line: line
            )
        }
    }

    @MainActor
    private func attach(_ name: String, from app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
