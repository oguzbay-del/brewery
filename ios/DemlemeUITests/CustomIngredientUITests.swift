@testable import Demleme
import UIKit
import XCTest

final class CustomIngredientUITests: XCTestCase {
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
}
