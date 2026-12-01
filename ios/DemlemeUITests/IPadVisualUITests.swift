import XCTest

/// iPad visual checks (UIQ-11): screenshots as attachments and accessibility audits.
/// Run on iPad Pro 11-inch and 13-inch. The tests skip on an iPhone.
final class IPadVisualUITests: XCTestCase {
    private static let orientations: [(String, UIDeviceOrientation)] = [
        ("landscape", .landscapeLeft),
        ("portrait", .portrait),
    ]

    override func setUpWithError() throws {
        continueAfterFailure = true
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad only")
    }

    @MainActor
    override func tearDown() async throws {
        XCUIDevice.shared.orientation = .portrait
    }

    @MainActor
    private func launch(orientation: UIDeviceOrientation, gallery: Bool) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += [
            "-AppleLanguages", "(en)",
            "-AppleLocale", "en_US",
            "-ApplePersistenceIgnoreState", "YES",
        ]
        if gallery { app.launchArguments.append("-KitGallery") }
        app.launchEnvironment["GRISTORA_UITEST_MODULES"] = "core:on,production:on"
        app.launch()
        XCUIDevice.shared.orientation = orientation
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
    private func attachHierarchy(_ name: String, from app: XCUIApplication) {
        let attachment = XCTAttachment(string: app.debugDescription)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    @MainActor
    private func audit(
        _ element: XCUIElement,
        for types: XCUIAccessibilityAuditType,
        name: String,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        do {
            try element.performAccessibilityAudit(for: types)
        } catch {
            XCTFail("\(name): \(error.localizedDescription)", file: file, line: line)
        }
    }

    @MainActor
    private func auditScreen(_ screen: XCUIElement, and app: XCUIApplication, name: String) {
        audit(
            app,
            for: .all.subtracting(.contrast).subtracting(.dynamicType),
            name: "\(name)-shell"
        )
        audit(screen, for: .contrast, name: "\(name)-contrast")
        audit(screen, for: .dynamicType, name: "\(name)-dynamic-type")
    }

    /// The window must contain every hittable control. System scroll containers can expose
    /// accessibility frames larger than the window even when their controls are visible.
    @MainActor
    private func assertControlFramesInsideWindow(
        _ app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let window = app.windows.firstMatch.frame
        let controlTypes: [XCUIElement.ElementType] = [
            .button,
            .cell,
            .link,
            .textField,
            .secureTextField,
            .searchField,
            .slider,
            .toggle,
            .checkBox,
            .radioButton,
            .menuItem,
            .stepper,
            .picker,
            .popUpButton,
            .segmentedControl,
        ]
        for type in controlTypes {
            for element in app.descendants(matching: type).allElementsBoundByIndex where element.isHittable {
                let frame = element.frame
                XCTAssertTrue(
                    window.insetBy(dx: -1, dy: -1).contains(frame),
                    "\(type) \(element.identifier) \(element.label) is outside the window: \(frame)",
                    file: file,
                    line: line
                )
            }
        }
    }

    @MainActor
    func testKitGallery() throws {
        for (name, orientation) in Self.orientations {
            let app = launch(orientation: orientation, gallery: true)
            XCTAssertTrue(app.staticTexts["Buttons"].waitForExistence(timeout: 5))
            let disabledPrimary = app.buttons["Disabled primary"]
            let disabledSecondary = app.buttons["Disabled secondary"]
            XCTAssertTrue(disabledPrimary.exists)
            XCTAssertFalse(disabledPrimary.isEnabled)
            XCTAssertTrue(disabledSecondary.exists)
            XCTAssertFalse(disabledSecondary.isEnabled)
            attach("kit-gallery-\(name)", from: app)
            // Documented exclusion: the gallery has long text on purpose. It wraps and then truncates.
            try app.performAccessibilityAudit(for: .all.subtracting(.textClipped))
            app.terminate()
        }
    }

    @MainActor
    func testMainScreens() throws {
        for (name, orientation) in Self.orientations {
            let app = launch(orientation: orientation, gallery: false)
            XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5))
            let homeScreen = app.descendants(matching: .any)["shell.screen.home"]
            XCTAssertTrue(homeScreen.waitForExistence(timeout: 5), app.debugDescription)
            attach("home-\(name)", from: app)
            attachHierarchy("home-hierarchy-\(name)", from: app)
            auditScreen(homeScreen, and: app, name: "home-\(name)")
            assertControlFramesInsideWindow(app)

            let settings = settingsNavigationItem(in: app)
            XCTAssertTrue(settings.waitForExistence(timeout: 5), app.debugDescription)
            XCTAssertTrue(settings.isHittable, app.debugDescription)
            settings.tap()
            XCTAssertTrue(app.descendants(matching: .any)["module.row.production"].waitForExistence(timeout: 5))
            let settingsScreen = app.descendants(matching: .any)["shell.screen.settings"]
            XCTAssertTrue(settingsScreen.waitForExistence(timeout: 5), app.debugDescription)
            attach("settings-\(name)", from: app)
            attachHierarchy("settings-hierarchy-\(name)", from: app)
            auditScreen(settingsScreen, and: app, name: "settings-\(name)")
            assertControlFramesInsideWindow(app)
            app.terminate()
        }
    }
}
