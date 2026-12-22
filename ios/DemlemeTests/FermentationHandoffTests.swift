import XCTest
@testable import Demleme

final class FermentationHandoffTests: XCTestCase {
    func testYeastStepNamesOpenTheSheet() {
        XCTAssertTrue(FermentationHandoffRule.canOpen(currentStepName: "Yeast"))
        XCTAssertTrue(FermentationHandoffRule.canOpen(currentStepName: "Yeast addition"))
        XCTAssertTrue(FermentationHandoffRule.canOpen(currentStepName: "Maya ekleme"))
    }

    func testOtherStepsDoNotOpenTheSheet() {
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepName: "Mash"))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepName: "Boil"))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepName: ""))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepName: nil))
    }

    func testNumbersWithDotAndComma() {
        XCTAssertEqual(FermentationHandoffRule.number("1.048"), 1.048)
        XCTAssertEqual(FermentationHandoffRule.number("1,048"), 1.048)
        XCTAssertEqual(FermentationHandoffRule.number(" 20 "), 20)
        XCTAssertNil(FermentationHandoffRule.number(""))
        XCTAssertNil(FermentationHandoffRule.number("abc"))
    }

    func testValidReadingsPass() throws {
        let result = FermentationHandoffRule.readings(
            originalGravityText: "1.048",
            volumeLText: "20"
        )
        let readings = try result.get()
        XCTAssertEqual(readings.originalGravity, 1.048)
        XCTAssertEqual(readings.volumeL, 20)
    }

    func testGravityOutOfBoundsFails() {
        XCTAssertEqual(
            FermentationHandoffRule.readings(originalGravityText: "48", volumeLText: "20"),
            .failure(.invalidOriginalGravity)
        )
        XCTAssertEqual(
            FermentationHandoffRule.readings(originalGravityText: "", volumeLText: "20"),
            .failure(.invalidOriginalGravity)
        )
    }

    func testZeroOrMissingVolumeFails() {
        XCTAssertEqual(
            FermentationHandoffRule.readings(originalGravityText: "1.048", volumeLText: "0"),
            .failure(.invalidVolume)
        )
        XCTAssertEqual(
            FermentationHandoffRule.readings(originalGravityText: "1.048", volumeLText: ""),
            .failure(.invalidVolume)
        )
    }

    func testHandoffTextsExistInBothLocales() {
        for key in [
            "handoff", "handoff_title", "handoff_hint", "original_gravity", "fermenter_volume",
            "save", "cancel", "handoff_error", "handoff_offline", "invalid_gravity", "invalid_volume",
        ] {
            XCTAssertNotEqual(
                BrewDayText.local(key, locale: .tr),
                key,
                "missing Turkish text for \(key)"
            )
            XCTAssertNotEqual(
                BrewDayText.local(key, locale: .en),
                key,
                "missing English text for \(key)"
            )
        }
        XCTAssertNotEqual(BrewDayText.handoff, "")
        XCTAssertNotEqual(BrewDayText.invalidInput(.invalidOriginalGravity), "")
    }
}
