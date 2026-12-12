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

    /// E56 visual check. Run it on an 11 inch iPad and a 13 inch iPad
    /// destination (the workflow picks the size per run). It captures the
    /// portrait and landscape layouts. It skips on iPhone.
    @MainActor
    func testE56LayoutEditorScreenshotsOnIPad() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad visual check")
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 10))

        let orientations: [(UIDeviceOrientation, String)] = [
            (.portrait, "portrait"),
            (.landscapeLeft, "landscape"),
        ]
        let device = XCUIDevice.shared
        for (orientation, name) in orientations {
            device.orientation = orientation
            let window = app.windows.firstMatch
            XCTAssertTrue(window.waitForExistence(timeout: 5))
            let attachment = XCTAttachment(screenshot: window.screenshot())
            attachment.name = "e56-\(name)-\(UIDevice.current.model)"
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        device.orientation = .portrait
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
