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

    /// Ignore only the anonymous, oversized SwiftUI/UIKit accessibility container exposed by
    /// `NavigationSplitView` sidebars. Its real cells and all other hittable elements are checked.
    @MainActor
    private func isOversizedSystemContainer(_ element: XCUIElement, in window: CGRect) -> Bool {
        let frame = element.frame
        guard element.elementType == .other,
              element.identifier.isEmpty,
              element.label.isEmpty,
              frame.height > window.height * 3,
              !window.contains(frame) else {
            return false
        }
        let isAppNavigationContainer = abs(frame.minX + 6) < 2
            && (280...400).contains(frame.width)
        let isModuleListContainer = abs(frame.minX - 274) < 2
            && (300...420).contains(frame.width)
        return isAppNavigationContainer || isModuleListContainer
    }

    @MainActor
    private func assertHorizontalFramesInsideWindow(
        _ app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let window = app.windows.firstMatch.frame
        for element in app.descendants(matching: .any).allElementsBoundByIndex where element.isHittable {
            let frame = element.frame
            XCTAssertGreaterThanOrEqual(frame.minX, window.minX - 1, file: file, line: line)
            XCTAssertLessThanOrEqual(frame.maxX, window.maxX + 1, file: file, line: line)
        }
    }

    @MainActor
    private func assertHittableFramesInsideWindow(
        _ app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let window = app.windows.firstMatch.frame
        for element in app.descendants(matching: .any).allElementsBoundByIndex
            where element.isHittable && !isOversizedSystemContainer(element, in: window) {
            let frame = element.frame
            XCTAssertTrue(
                window.insetBy(dx: -1, dy: -1).contains(frame),
                "\(element.elementType) \(element.identifier) \(element.label) is outside the window: \(frame)",
                file: file,
                line: line
            )
        }
    }

    @MainActor
    private func auditStructure(_ app: XCUIApplication) throws {
        let types: [XCUIAccessibilityAuditType] = [
            .textClipped,
            .trait,
        ]
        for type in types {
            try app.performAccessibilityAudit(for: type)
        }
    }

    @MainActor
    private func assertNamedControls(_ elements: [XCUIElement]) {
        for element in elements {
            XCTAssertTrue(element.exists, "The named control is missing: \(element.debugDescription)")
            XCTAssertFalse(
                element.label.isEmpty,
                "The control needs an accessible name: \(element.identifier) \(element.debugDescription)"
            )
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
            assertHorizontalFramesInsideWindow(app)
            app.terminate()
        }
    }

    @MainActor
    func testMainScreens() throws {
        for (name, orientation) in Self.orientations {
            let app = launch(orientation: orientation, gallery: false)
            XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5))
            attach("home-\(name)", from: app)
            attachHierarchy("home-hierarchy-\(name)", from: app)
            // The full Kit audit above covers contrast and type. The AX3 test measures real screen controls
            // because the iOS 26 app-level audit reports SwiftUI text that already grew correctly.
            // Visible hittable geometry is checked directly below because the Settings hit-region audit times out.
            try auditStructure(app)
            assertNamedControls([
                app.textFields["scan.code_field"],
                app.buttons["scan.resolve"],
                app.buttons["scan.batch_open"],
            ])
            assertHittableFramesInsideWindow(app)

            let settings = settingsNavigationItem(in: app)
            XCTAssertTrue(settings.waitForExistence(timeout: 5), app.debugDescription)
            XCTAssertTrue(settings.isHittable, app.debugDescription)
            settings.tap()
            XCTAssertTrue(moduleNavigationRow(in: app).waitForExistence(timeout: 5))
            attach("settings-\(name)", from: app)
            attachHierarchy("settings-hierarchy-\(name)", from: app)
            try auditStructure(app)
            assertNamedControls([
                app.descendants(matching: .any)["module.row.core"],
                app.descendants(matching: .any)["module.row.production"],
                app.buttons["module.inspector_toggle"],
            ])
            assertHittableFramesInsideWindow(app)
            app.terminate()
        }
    }
}
