@testable import Demleme
import XCTest

/// The recipe editor tools menu (E47) and the batch entry (E46) show only with the live services and a loaded document.
@MainActor
final class RecipeEditorToolsMenuTests: XCTestCase {
    func testMenuIsHiddenWithoutLive() {
        XCTAssertFalse(IPadRecipeEditorView.showsToolsMenu(hasLive: false, hasDocument: true))
    }

    func testMenuIsHiddenWithoutDocument() {
        XCTAssertFalse(IPadRecipeEditorView.showsToolsMenu(hasLive: true, hasDocument: false))
    }

    func testMenuIsHiddenWithoutLiveAndDocument() {
        XCTAssertFalse(IPadRecipeEditorView.showsToolsMenu(hasLive: false, hasDocument: false))
    }

    func testMenuIsShownWithLiveAndDocument() {
        XCTAssertTrue(IPadRecipeEditorView.showsToolsMenu(hasLive: true, hasDocument: true))
    }

    func testBatchStartsFromAnApprovedVersion() {
        XCTAssertTrue(IPadRecipeEditorView.canStartBatch(status: "approved", hasLive: true))
    }

    func testBatchDoesNotStartFromADraft() {
        XCTAssertFalse(IPadRecipeEditorView.canStartBatch(status: "draft", hasLive: true))
    }

    func testBatchDoesNotStartWithoutLive() {
        XCTAssertFalse(IPadRecipeEditorView.canStartBatch(status: "approved", hasLive: false))
    }

    func testBatchDoesNotStartWithoutStatus() {
        XCTAssertFalse(IPadRecipeEditorView.canStartBatch(status: nil, hasLive: true))
    }
}
