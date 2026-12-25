import XCTest

@testable import Demleme

final class IPadE12AcidDraftTests: XCTestCase {
    private let locale = Locale(identifier: "en_US")

    private func filled() -> IPadE12AcidDraft {
        var draft = IPadE12AcidDraft()
        draft.mashPh = "5.8"
        draft.targetPh = "5.4"
        draft.spargeTargetPh = "5.8"
        draft.spargeWaterPh = "7.4"
        draft.grain = "5"
        draft.sparge = "10"
        return draft
    }

    func testAFilledDraftGivesTheServerFields() throws {
        let input = try XCTUnwrap(filled().input(locale: locale))

        XCTAssertEqual(input.grainKg, 5)
        XCTAssertEqual(input.spargeBicarbonatePpm, 0)
        XCTAssertEqual(input.body["mash_thickness_l_per_kg"] as? Double, 3)
        XCTAssertEqual(input.body["acid"] as? String, "lactic")
    }

    func testAnEmptyGrainFieldGivesNoRequest() {
        var draft = filled()
        draft.grain = ""

        XCTAssertNil(draft.input(locale: locale))
    }

    func testTheAnswerDecodes() throws {
        let data = Data(#"{"mash_amount": 4.5, "sparge_acid_ml": 1, "sparge_l": 10}"#.utf8)

        let result = try JSONDecoder().decode(IPadE12AcidResult.self, from: data)

        XCTAssertEqual(result, IPadE12AcidResult(mashAmount: 4.5, spargeAcidMl: 1))
    }
}
