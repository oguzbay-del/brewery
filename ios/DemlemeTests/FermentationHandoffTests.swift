@testable import Demleme
import XCTest

final class FermentationHandoffTests: XCTestCase {
    func testPitchStepOpensTheSheet() {
        XCTAssertTrue(FermentationHandoffRule.canOpen(currentStepKind: "pitch"))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepKind: "Pitch"))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepKind: "pitch addition"))
    }

    func testOtherStepsDoNotOpenTheSheet() {
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepKind: "mash"))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepKind: "boil"))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepKind: ""))
        XCTAssertFalse(FermentationHandoffRule.canOpen(currentStepKind: nil))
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
            "save", "cancel", "handoff_error", "handoff_offline", "handoff_readings_saved",
            "invalid_gravity", "invalid_volume",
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
