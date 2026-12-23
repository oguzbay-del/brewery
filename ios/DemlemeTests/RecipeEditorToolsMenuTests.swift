import XCTest
@testable import Demleme

/// The recipe editor tools menu (E47) shows only with the live services and a loaded document.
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
}
