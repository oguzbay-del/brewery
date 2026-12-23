import XCTest
@testable import Demleme

/// The live adapter of the iPhone quick batch form (E46).
@MainActor
final class PhoneQuickBatchLiveTests: XCTestCase {
    func testOnlyApprovedRecipesAreOptions() {
        let rows: [[String: Any]] = [
            ["id": "r1", "name": "Pale ale", "approved_version_id": "v1"],
            ["id": "r2", "name": "Draft only", "approved_version_id": NSNull()],
            ["id": "r3", "name": "No version"],
        ]

        XCTAssertEqual(
            LivePhoneQuickBatchRecipeLoader.options(rows),
            [PhoneQuickBatchRecipeOption(id: "v1", title: "Pale ale")]
        )
    }

    func testPresentationStartsABatchInBothLanguages() {
        let turkish = PhoneLiveQuickBatchDestination.presentation(recipes: [], locale: .tr)
        let english = PhoneLiveQuickBatchDestination.presentation(recipes: [], locale: .en)

        XCTAssertEqual(turkish.title, "Hızlı parti")
        XCTAssertEqual(english.title, "Quick batch")
        XCTAssertTrue(PhoneScreenScope.allows(english.startAction.capability, for: english.screen))
    }
}
