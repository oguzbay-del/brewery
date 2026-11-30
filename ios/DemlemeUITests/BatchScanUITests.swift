import XCTest

/// Batch scan regression: add and de-duplicate (issue #599, W1-I07).
///
/// This file uses only the batch-scan identifiers that `DemlemeUITests.swift`
/// already depends on: `scan.batch_open`, `batch.code_field`, `batch.add`.
/// It does not use `batch.count` or a remove control because the batch screen
/// source was not available when this file was written.
final class BatchScanUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    /// Launches the app in English with the production module on.
    @MainActor
    private func launch() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launchEnvironment["GRISTORA_UITEST_MODULES"] = "core:on,production:on"
        app.launch()
        return app
    }

    /// Opens the batch scan screen and returns the code field.
    @MainActor
    private func openBatchScan(_ app: XCUIApplication) -> XCUIElement {
        let open = app.buttons["scan.batch_open"]
        XCTAssertTrue(open.waitForExistence(timeout: 5), "batch_open is missing")
        open.tap()
        let field = app.textFields["batch.code_field"]
        XCTAssertTrue(field.waitForExistence(timeout: 5), "batch.code_field is missing")
        return field
    }

    @MainActor
    private func add(_ code: String, to field: XCUIElement, in app: XCUIApplication) {
        field.tap()
        field.typeText(code)
        let add = app.buttons["batch.add"]
        XCTAssertTrue(add.waitForExistence(timeout: 5), "batch.add is missing")
        add.tap()
    }

    /// Predicate for a listed keg code. The label may carry a suffix, so match the prefix.
    private var kegPredicate: NSPredicate {
        NSPredicate(format: "label BEGINSWITH %@", "KEG-")
    }

    /// Number of listed keg codes. Waits for the first one when `expectAtLeastOne` is true.
    @MainActor
    private func kegRowCount(in app: XCUIApplication, expectAtLeastOne: Bool) -> Int {
        let matches = app.staticTexts.matching(kegPredicate)
        if expectAtLeastOne {
            XCTAssertTrue(
                matches.firstMatch.waitForExistence(timeout: 5),
                "the added code does not appear in the batch list"
            )
        }
        return matches.count
    }

    /// Sends the same code twice. The list must not grow.
    @MainActor
    func testDuplicateCodeAddsOneRow() throws {
        let app = launch()
        let field = openBatchScan(app)

        add("KEG-1", to: field, in: app)
        let afterFirst = kegRowCount(in: app, expectAtLeastOne: true)
        XCTAssertEqual(afterFirst, 1, "one code must add one row")

        add("KEG-1", to: field, in: app)
        let afterDuplicate = kegRowCount(in: app, expectAtLeastOne: true)
        XCTAssertEqual(afterDuplicate, afterFirst, "a duplicate code added a second row")
    }

    /// Sends two different codes. The list must grow by two.
    /// This test proves that the row counter used above really counts rows,
    /// so the equality in `testDuplicateCodeAddsOneRow` is not vacuous.
    @MainActor
    func testDistinctCodesAddTwoRows() throws {
        let app = launch()
        let field = openBatchScan(app)

        add("KEG-1", to: field, in: app)
        add("KEG-2", to: field, in: app)
        let afterBoth = kegRowCount(in: app, expectAtLeastOne: true)
        XCTAssertEqual(afterBoth, 2, "two different codes must add two rows")
    }

    /// Removes one of two listed codes. The removed row disappears and one row stays.
    ///
    /// This test is disabled: the batch screen gives the remove control no identifier
    /// that this file can read. The task says to report the limitation, not to guess.
    /// Enable this test after the remove identifier is added to the batch screen.
    @MainActor
    func disabledTestRemoveOneCode() throws {
        throw XCTSkip("no accessibility identifier on the batch remove control")
    }
}
