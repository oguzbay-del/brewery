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

    @MainActor
    func testE57NotificationRoutingCapturesIPadScreenshots() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad visual check")
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))

        let orientations: [(UIDeviceOrientation, String)] = [
            (.portrait, "portrait"),
            (.landscapeLeft, "landscape"),
        ]
        for (orientation, label) in orientations {
            XCUIDevice.shared.orientation = orientation
            let host = XCTAttachment(screenshot: app.screenshot())
            host.name = "E57-host-\(UIDevice.current.name)-\(label)"
            host.lifetime = .keepAlways
            add(host)

            let screen = app.otherElements["screen.e57"]
            if screen.waitForExistence(timeout: 2) {
                let screenShot = XCTAttachment(screenshot: screen.screenshot())
                screenShot.name = "E57-screen-\(UIDevice.current.name)-\(label)"
                screenShot.lifetime = .keepAlways
                add(screenShot)
            }
        }
        XCUIDevice.shared.orientation = .portrait
    }
}
