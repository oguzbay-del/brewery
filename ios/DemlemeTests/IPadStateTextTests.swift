@testable import Demleme
import XCTest

final class IPadStateTextTests: XCTestCase {
    func testEveryRecipeKindHasATitle() {
        for kind in IPadE33RecipeKind.allCases {
            XCTAssertNotNil(IPadText.stateValues[kind.catalogKey], kind.catalogKey)
        }
    }

    func testSearchAndWaterTextsExistInBothLocales() {
        for key in ["searchTitle", "searchPlaceholder", "water", "mash", "recipe.kind.title"] {
            XCTAssertNotNil(IPadText.stateValues[key], key)
            XCTAssertFalse(IPadText.state(key, locale: .tr).isEmpty, key)
            XCTAssertFalse(IPadText.state(key, locale: .en).isEmpty, key)
        }
    }

    func testUnknownKeyDoesNotCrash() {
        XCTAssertEqual(IPadText.state("no_such_key", locale: .en), "Records")
    }
}
