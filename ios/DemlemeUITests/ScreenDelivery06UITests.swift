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
