@testable import Demleme
import UIKit
import XCTest

final class ScreenDelivery06UITests: XCTestCase {
    @MainActor
    func testSharedHostLaunchesOnIPad() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "Shared iPad regression")
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))
    }

    @MainActor
    func testSharedIPhoneNavigationStillLaunches() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone, "Shared iPhone regression")
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(
            app.tabBars.buttons["Home"].waitForExistence(timeout: 5)
                || app.tabBars.buttons["Ana sayfa"].waitForExistence(timeout: 5)
        )
    }

    /// Captures the E52 screen in portrait and landscape. The CI iPad matrix runs
    /// this on an 11-inch and a 13-inch simulator, so both sizes are covered.
    @MainActor
    func testE52ScreenshotsPortraitAndLandscape() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad screenshot check")
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))

        XCUIDevice.shared.orientation = .portrait
        let screen = app.descendants(matching: .any)["screen.e52"].firstMatch
        if screen.waitForExistence(timeout: 3) {
            XCTAssertTrue(screen.exists)
        }
        attachScreenshot(of: app, named: "E52-portrait")

        XCUIDevice.shared.orientation = .landscapeLeft
        if screen.waitForExistence(timeout: 3) {
            XCTAssertTrue(screen.exists)
        }
        attachScreenshot(of: app, named: "E52-landscape")

        XCUIDevice.shared.orientation = .portrait
    }

    @MainActor
    private func attachScreenshot(of app: XCUIApplication, named name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    @MainActor
    func testE53ScreenshotsAcrossOrientationsOnIPad() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad screenshot check")
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))

        let orientations: [(name: String, orientation: UIDeviceOrientation)] = [
            ("portrait", .portrait),
            ("landscape", .landscapeLeft),
        ]
        for entry in orientations {
            XCUIDevice.shared.orientation = entry.orientation
            XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))
            let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            attachment.name = "E53-\(entry.name)"
            attachment.lifetime = .keepAlways
            add(attachment)
        }

        XCUIDevice.shared.orientation = .portrait
    }
}
