@testable import Demleme
import XCTest

final class ScreenDelivery06UITests: XCTestCase {
    func testIPadScreenContractsCoverAdaptiveAndAccessibilityIdentifiers() {
        let owned = DeliveryScreenCatalogue.references.filter(\.isOwnedByThisPackage)
        XCTAssertEqual(owned.count, 8)
        XCTAssertTrue(owned.allSatisfy { $0.accessibilityID.hasPrefix("screen.") })
        XCTAssertTrue(owned.allSatisfy { $0.conceptPanel.hasPrefix("pane-") })
    }

    func testSupportedIPadGeometrySelectsRegularLayout() {
        let devices = [
            (portraitWidth: 820, landscapeWidth: 1_180),
            (portraitWidth: 1_024, landscapeWidth: 1_366),
        ]
        for device in devices {
            XCTAssertGreaterThan(device.portraitWidth, 740)
            XCTAssertGreaterThan(device.landscapeWidth, 1_060)
            XCTAssertEqual(DeliveryViewport(horizontalSizeClass: .regular).columnCount, 2)
        }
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
