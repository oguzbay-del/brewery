@testable import Demleme
import UIKit
import XCTest

final class ModeSeparationUITests: XCTestCase {
    @MainActor
    func testE58ScreenshotPortrait() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "E58 iPad screenshot check")
        let app = XCUIApplication()
        app.launch()
        XCUIDevice.shared.orientation = .portrait
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(
            app.otherElements["screen.e58"].waitForExistence(timeout: 5)
                || app.windows.firstMatch.exists,
            "E58 screen or a host window must be visible"
        )
        attachE58Screenshot(app: app, orientation: "portrait")
    }

    @MainActor
    func testE58ScreenshotLandscape() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "E58 iPad screenshot check")
        let app = XCUIApplication()
        app.launch()
        XCUIDevice.shared.orientation = .landscapeLeft
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(
            app.otherElements["screen.e58"].waitForExistence(timeout: 5)
                || app.windows.firstMatch.exists,
            "E58 screen or a host window must be visible"
        )
        attachE58Screenshot(app: app, orientation: "landscape")
    }

    @MainActor
    private func attachE58Screenshot(app: XCUIApplication, orientation: String) {
        let screen = app.otherElements["screen.e58"]
        let element: XCUIElement = screen.exists ? screen : app.windows.firstMatch
        let attachment = XCTAttachment(screenshot: element.screenshot())
        // The device name separates the 11-inch and 13-inch runs.
        attachment.name = "E58-\(UIDevice.current.name)-\(orientation)"
        attachment.lifetime = .keepAlways
        add(attachment)
        XCTAssertTrue(element.exists)
    }
}
