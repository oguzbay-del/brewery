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

extension IPadVisualUITests {
    @MainActor
    func testE55OperatorViewScreenshots() throws {
        try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "iPad only")
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.windows.firstMatch.waitForExistence(timeout: 5))
        // Wait briefly for the operator screen if the app opens it directly.
        _ = app.otherElements["screen.e55"].waitForExistence(timeout: 2)
        takeE55Screenshot(named: "E55 portrait")
        XCUIDevice.shared.orientation = .landscapeLeft
        takeE55Screenshot(named: "E55 landscape")
        XCUIDevice.shared.orientation = .portrait
    }

    private func takeE55Screenshot(named name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
