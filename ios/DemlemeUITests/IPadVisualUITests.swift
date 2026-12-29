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
        // Before the launch: a rotation after it leaves system containers with the old height.
        XCUIDevice.shared.orientation = orientation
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

    /// Report mode: compare with a committed baseline when one exists. A difference is an
    /// attachment and a log line, not a failure. Without a baseline the test only records the shot.
    @MainActor
    private func compareWithBaseline(_ name: String, orientation: String, from app: XCUIApplication) {
        let device = UIDevice.current.name.replacingOccurrences(of: " ", with: "-")
        let url = ScreenshotCompare.baselineURL(device: device, orientation: orientation, name: name)
        let current = app.screenshot()
        guard let data = try? Data(contentsOf: url), let baseline = UIImage(data: data) else {
            let note = XCTAttachment(string: "No baseline at \(url.path)")
            note.name = "baseline-missing-\(name)"
            note.lifetime = .keepAlways
            add(note)
            return
        }
        guard let result = ScreenshotCompare.compare(baseline, current.image) else { return }
        let summary = XCTAttachment(
            string: "ratio=\(result.ratio) different=\(result.differentPixels) sizeMatches=\(result.sizeMatches)"
        )
        summary.name = "baseline-compare-\(name)"
        summary.lifetime = .keepAlways
        add(summary)
        if !result.passes(threshold: ScreenshotCompare.defaultThreshold) {
            XCTContext.runActivity(named: "Baseline differs: \(name)") { _ in }
        }
    }

    @MainActor
    private func attachHierarchy(_ name: String, from app: XCUIApplication) {
        let attachment = XCTAttachment(string: app.debugDescription)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /// Ignore only the anonymous SwiftUI/UIKit accessibility containers of the sidebars. The
    /// containers of the app sidebar have no height limit (owner decision K66, #1964). The one of
    /// the module list must be higher than three windows. The real cells, buttons and texts in them,
    /// and all other hittable elements, are checked.
    @MainActor
    private func isAnonymousSystemContainer(_ element: XCUIElement, in window: CGRect) -> Bool {
        let frame = element.frame
        guard element.elementType == .other,
              element.identifier.isEmpty,
              element.label.isEmpty,
              !window.contains(frame) else {
            return false
        }
        // #2193 moved the app sidebar. The same anonymous containers now start at minX -20.
        // Older builds used minX -6. K66 still exempts these system containers at each height.
        let isAppNavigationContainer = (abs(frame.minX + 20) < 2 || abs(frame.minX + 6) < 2)
            && (280...400).contains(frame.width)
        let isModuleListContainer = abs(frame.minX - 274) < 2
            && (300...420).contains(frame.width)
            && frame.height > window.height * 3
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
            // `isHittable` is second: for such a container it can fail and stop the test.
            where !isAnonymousSystemContainer(element, in: window) && element.isHittable {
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
            compareWithBaseline("kit-gallery", orientation: name, from: app)
            // Documented exclusion: the gallery has long text on purpose. It wraps and then truncates.
            audit(app, excluding: .textClipped)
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
            compareWithBaseline("home", orientation: name, from: app)
            attachHierarchy("home-hierarchy-\(name)", from: app)
            audit(app)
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
            compareWithBaseline("settings", orientation: name, from: app)
            attachHierarchy("settings-hierarchy-\(name)", from: app)
            audit(app)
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

/// Accessibility audit.
extension IPadVisualUITests {
    /// Three parts that together are `.all`. Contrast is first, on the screen as it is. The last
    /// part is a subtraction, so that no audit type can drop out.
    @MainActor private static let auditParts: [(String, XCUIAccessibilityAuditType)] = [
        ("contrast", .contrast),
        ("text size", [.dynamicType, .textClipped]),
        ("other", XCUIAccessibilityAuditType.all.subtracting([.contrast, .dynamicType, .textClipped])),
    ]

    /// One call for each part: one call with all types can pass the time limit of XCTest
    /// (error -56), and then the test stops. Every issue stays a failure.
    @MainActor
    private func audit(
        _ app: XCUIApplication,
        excluding: XCUIAccessibilityAuditType = [],
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        for (name, part) in Self.auditParts {
            do {
                try app.performAccessibilityAudit(for: part.subtracting(excluding)) { issue in
                    // The log names the element; the issue stays a failure.
                    var element = "no element"
                    if let found = issue.element {
                        element = "\(found.identifier) \(found.label) \(found.frame)"
                    }
                    print("audit \(name): \(issue.detailedDescription) [\(element)]")
                    return false
                }
            } catch {
                XCTFail("The \(name) audit did not complete: \(error)", file: file, line: line)
            }
        }
    }
}

/// Screens with fixture data (E01, E02, E15, E16, E29). An extension of the same class, so the
/// iPad job runs these tests with `-only-testing`.
extension IPadVisualUITests {
    @MainActor
    private func launchFixture(
        _ screen: String?,
        orientation: UIDeviceOrientation
    ) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += [
            "-AppleLanguages", "(en)",
            "-AppleLocale", "en_US",
            "-ApplePersistenceIgnoreState", "YES",
        ]
        app.launchEnvironment["GRISTORA_UITEST_MODULES"] = "core:on,production:on"
        if let screen {
            app.launchEnvironment["GRISTORA_UITEST_SCREEN"] = screen
        } else {
            app.launchArguments.append("-IPadE01E10")
        }
        // Before the launch: a rotation after it leaves system containers with the old height.
        XCUIDevice.shared.orientation = orientation
        app.launch()
        return app
    }

    /// Screenshot, baseline report, accessibility audit and geometry check of one screen.
    @MainActor
    private func verifyFixtureScreen(
        _ name: String,
        screen: String?,
        ready: (XCUIApplication) -> XCUIElement
    ) throws {
        for (orientationName, orientation) in Self.orientations {
            let app = launchFixture(screen, orientation: orientation)
            XCTAssertTrue(ready(app).waitForExistence(timeout: 5), app.debugDescription)
            attach("\(name)-\(orientationName)", from: app)
            compareWithBaseline(name, orientation: orientationName, from: app)
            audit(app)
            assertHittableFramesInsideWindow(app)
            app.terminate()
        }
    }

    @MainActor
    func testRecipeWizardFixture() throws {
        try verifyFixtureScreen("e01", screen: nil) {
            $0.descendants(matching: .any)["ipad.screen.e01"]
        }
    }

    @MainActor
    func testRecipeEditorFixture() throws {
        try verifyFixtureScreen("e02", screen: "e02") {
            $0.descendants(matching: .any)["ipad.record.fixture-e02-1"]
        }
    }

    @MainActor
    func testBatchSummaryFixture() throws {
        try verifyFixtureScreen("e15", screen: "e15") { $0.staticTexts["Batch 24-07"] }
    }

    @MainActor
    func testToolsFixture() throws {
        try verifyFixtureScreen("e16", screen: "e16") { $0.textFields.firstMatch }
    }

    @MainActor
    func testEquipmentWizardFixture() throws {
        try verifyFixtureScreen("e29", screen: "e29") { $0.staticTexts["No equipment profile"] }
    }
}
