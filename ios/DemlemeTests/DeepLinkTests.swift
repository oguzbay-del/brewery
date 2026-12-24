@testable import Demleme
import Foundation
import XCTest

final class DeepLinkTests: XCTestCase {
    private let batchID = "0192f1c0-7a3b-7000-8000-00000000000c"

    func testBrewDayLinkGivesTheBatch() throws {
        let url = try XCTUnwrap(URL(string: "gristora://brew-day/\(batchID)"))

        XCTAssertEqual(DeepLink(url: url), .brewDay(batchID: batchID))
    }

    func testActivityURLIsReadBack() throws {
        let attributes = BrewDayActivityAttributes(batchID: batchID, batchName: "B-1", nextLabel: "Next")
        let url = try XCTUnwrap(attributes.deepLinkURL)

        XCTAssertEqual(DeepLink(url: url), .brewDay(batchID: batchID))
    }

    func testPaperSheetCodeGivesTheBatch() throws {
        let url = try XCTUnwrap(URL(string: DeepLink.paper(batchID: batchID).url))

        XCTAssertEqual(DeepLink(url: url), .paper(batchID: batchID))
    }

    func testOtherURLsGiveNil() throws {
        let others = [
            "gristora://recipe/\(batchID)",
            "gristora://brew-day",
            "gristora://brew-day/",
            "gristora://brew-day/not-a-uuid",
            "gristora://brew-day/\(batchID)/extra",
            "gristora://paper/not-a-uuid",
            "https://brew-day/\(batchID)"
        ]
        for text in others {
            let url = try XCTUnwrap(URL(string: text))

            XCTAssertNil(DeepLink(url: url), text)
        }
    }
}
