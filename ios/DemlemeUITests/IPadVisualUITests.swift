import XCTest

/// iPad visual checks (UIQ-11): screenshots as attachments and accessibility audits.
/// Run on iPad Pro 11-inch and 13-inch. The tests skip on an iPhone.
final class IPadVisualUITests: XCTestCase {
    private static let orientations: [(String, UIDeviceOrientation)] = [
        ("landscape", .landscapeLeft),
        ("portrait", .portrait),
    ]
    private static let auditGroups: [(String, XCUIAccessibilityAuditType)] = [
        ("interaction", .action.union(.hitRegion)),
        ("contrast", .contrast.union(.textClipped)),
        ("structure", .elementDetection.union(.parentChild)),
        ("description", .sufficientElementDescription.union(.traits)),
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
    /// `NavigationSplitView`. All real cells and controls are checked.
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
            && (280 ... 400).contains(frame.width)
        let isModuleListContainer = abs(frame.minX - 274) < 2
            && (300 ... 420).contains(frame.width)
        return isAppNavigationContainer || isModuleListContainer
    }

    @MainActor
    private func assertFramesInsideWindow(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let window = app.windows.firstMatch.frame
        for element in app.descendants(matching: .any).allElementsBoundByIndex
            where element.isHittable && !isOversizedSystemContainer(element, in: window) {
            let frame = element.frame
            XCTAssertTrue(
                window.insetBy(dx: -1, dy: -1).contains(frame),
                "\(element.identifier) \(element.label) is outside the window: \(frame)",
                file: file,
                line: line
            )
        }
    }

    @MainActor
    private func assertNamedControls(_ elements: [XCUIElement]) {
        for element in elements {
            XCTAssertTrue(element.exists, "The named control is missing: \(element.debugDescription)")
            XCTAssertFalse(
                element.label.isEmpty,
                "The control needs an accessible name: \(element.identifier)"
            )
        }
    }

    @MainActor
    func testKitGallery() throws {
        for (name, orientation) in Self.orientations {
            let app = launch(orientation: orientation, gallery: true)
            XCTAssertTrue(app.staticTexts["Buttons"].waitForExistence(timeout: 5))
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
            attach("home-\(name)", from: app)
            attachHierarchy("home-hierarchy-\(name)", from: app)
            assertNamedControls([
                app.textFields["scan.code_field"],
                app.buttons["scan.resolve"],
                app.buttons["scan.batch_open"],
            ])
            assertFramesInsideWindow(app)

            let settings = settingsNavigationItem(in: app)
            XCTAssertTrue(settings.waitForExistence(timeout: 5), app.debugDescription)
            XCTAssertTrue(settings.isHittable, app.debugDescription)
            settings.tap()
            XCTAssertTrue(moduleNavigationRow(in: app).waitForExistence(timeout: 10), app.debugDescription)
            attach("settings-\(name)", from: app)
            attachHierarchy("settings-hierarchy-\(name)", from: app)
            assertNamedControls([
                app.descendants(matching: .any)["module.row.core"],
                app.descendants(matching: .any)["module.row.production"],
                app.buttons["module.inspector_toggle"],
            ])
            assertFramesInsideWindow(app)
            app.terminate()
        }
    }

    @MainActor
    func testHomeAccessibilityAudits() throws {
        for (name, orientation) in Self.orientations {
            for (group, auditType) in Self.auditGroups {
                let app = launch(orientation: orientation, gallery: false)
                XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5), app.debugDescription)
                try app.performAccessibilityAudit(for: auditType)
                attachHierarchy("home-audit-\(name)-\(group)", from: app)
                app.terminate()
            }
        }
    }

    @MainActor
    func testSettingsAccessibilityAudits() throws {
        for (name, orientation) in Self.orientations {
            for (group, auditType) in Self.auditGroups {
                let app = launch(orientation: orientation, gallery: false)
                XCTAssertTrue(app.staticTexts["app.title"].waitForExistence(timeout: 5), app.debugDescription)
                let settings = settingsNavigationItem(in: app)
                XCTAssertTrue(settings.waitForExistence(timeout: 5), app.debugDescription)
                settings.tap()
                XCTAssertTrue(moduleNavigationRow(in: app).waitForExistence(timeout: 10), app.debugDescription)
                try app.performAccessibilityAudit(for: auditType)
                attachHierarchy("settings-audit-\(name)-\(group)", from: app)
                app.terminate()
            }
        }
    }
}
