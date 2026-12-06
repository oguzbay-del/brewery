@testable import Demleme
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
}

/// The E54 visual check. The CI report job runs it on an 11-inch and a
/// 13-inch iPad. Each run takes a portrait and a landscape screenshot.
@MainActor
final class ScreenDelivery06IPadVisualTests: XCTestCase {
    func testE54ShowsTheCalibrationScreenInBothOrientations() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad visual check")
        let app = XCUIApplication()
        app.launch()

        let screen = app.descendants(matching: .any)["screen.e54"]
        XCTAssertTrue(screen.waitForExistence(timeout: 10), "The E54 screen is not reachable")
        addTeardownBlock {
            XCUIDevice.shared.orientation = .portrait
        }

        for orientation in [UIDeviceOrientation.portrait, .landscapeLeft] {
            XCUIDevice.shared.orientation = orientation
            XCTAssertTrue(screen.waitForExistence(timeout: 5))
            let name = orientation == .portrait ? "portrait" : "landscape"
            let shot = XCTAttachment(screenshot: app.screenshot())
            shot.name = "e54-\(name)"
            shot.lifetime = .keepAlways
            add(shot)
        }
    }
}
