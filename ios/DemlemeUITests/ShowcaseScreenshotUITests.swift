import XCTest

/// Product screenshots with the sample data of `tools/ekran/mock_api.py`.
///
/// The app runs as it does for a user: live services against the API base URL of the build.
/// The test runs only when `SHOT_DIR` is set (workflow `screenshots`), so normal CI skips it.
final class ShowcaseScreenshotUITests: XCTestCase {
    private static let recipeID = "0192f1c0-7a3b-7000-8000-000000000100"
    private static let brewingID = "0192f1c0-7a3b-7000-8000-000000000201"
    private static let fermentingID = "0192f1c0-7a3b-7000-8000-000000000200"

    private var folder = URL(fileURLWithPath: "/")
    private var language = "tr"

    override func setUpWithError() throws {
        continueAfterFailure = true
        let path = ProcessInfo.processInfo.environment["SHOT_DIR"]
        try XCTSkipUnless(path != nil, "Screenshot run only")
        folder = URL(fileURLWithPath: path ?? "/")
    }

    @MainActor
    func testTurkish() throws {
        try capture(language: "tr")
    }

    @MainActor
    func testEnglish() throws {
        try capture(language: "en")
    }

    @MainActor
    private func capture(language: String) throws {
        self.language = language
        let isPad = UIDevice.current.userInterfaceIdiom == .pad
        XCUIDevice.shared.orientation = isPad ? .landscapeLeft : .portrait
        folder.appendPathComponent("\(isPad ? "ipad" : "iphone")/\(language)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        if isPad { capturePad() } else { capturePhone() }
    }

    @MainActor
    private func capturePad() {
        shoot("01-ana-sayfa", launch(tab: "home"))
        shoot("02-bugun", launch(tab: "ipad.today"))
        workspacePane("03-uretim-panosu", title: language == "tr" ? "Üretim panosu" : "Production board")
        recipe("04-tarif-listesi", editor: "05-tarif-editoru")
        shoot("06-su-ve-mash-ph", launch(tab: "ipad.waterMash"))
        brewDay("07-demleme-gunu")
        fermentation("08-fermantasyon")
        workspacePane(
            "09-stok",
            title: language == "tr" ? "Stok ve alışveriş listesi" : "Inventory and shopping list"
        )
        shoot("10-takvim", launch(tab: "ipad.calendar"))
    }

    @MainActor
    private func capturePhone() {
        shoot("01-ana-sayfa", launch(tab: "home"))
        more("02-bugun", row: "e19")
        more("03-uretim-panosu", row: "e09")
        recipe("04-tarif-listesi", editor: "05-tarif-okuyucu")
        more("06-su-ve-mash-ph", row: "e12")
        brewDay("07-demleme-gunu")
        tankFermentation("08-fermantasyon")
        more("09-stok", row: "e07")
        more("10-takvim", row: "e32")
    }

    @MainActor
    private func launch(tab: String) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments += [
            "-AppleLanguages", "(\(language))",
            "-AppleLocale", language == "tr" ? "tr_TR" : "en_US",
            "-ApplePersistenceIgnoreState", "YES",
        ]
        app.launchEnvironment["GRISTORA_UITEST_TAB"] = tab
        app.launch()
        return app
    }

    @MainActor
    private func element(_ identifier: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: identifier).firstMatch
    }

    /// Taps the element if it shows in time. A missing element stays visible in the picture.
    @MainActor
    @discardableResult
    private func tap(_ identifier: String, in app: XCUIApplication) -> Bool {
        let target = element(identifier, in: app)
        for _ in 0..<6 {
            if target.waitForExistence(timeout: 3), target.isHittable {
                target.tap()
                return true
            }
            app.swipeUp()
        }
        XCTFail("No element \(identifier)\n\(app.debugDescription)")
        return false
    }

    /// Waits until the requests end, answers a system prompt and writes the screen to a file.
    @MainActor
    private func shoot(_ name: String, _ app: XCUIApplication) {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let alert = springboard.alerts.firstMatch
        if alert.waitForExistence(timeout: 4) {
            alert.buttons.element(boundBy: alert.buttons.count - 1).tap()
        }
        _ = app.activityIndicators.firstMatch.waitForNonExistence(timeout: 10)
        // The notification prompt of the brew day can come late.
        if alert.waitForExistence(timeout: 3) {
            alert.buttons.element(boundBy: alert.buttons.count - 1).tap()
            _ = alert.waitForNonExistence(timeout: 5)
        }
        // A picture of the home screen is not a product screenshot: fail and write nothing.
        guard app.state == .runningForeground else {
            XCTFail("The app is not open for \(name)")
            return
        }
        let data = XCUIScreen.main.screenshot().pngRepresentation
        XCTAssertNoThrow(try data.write(to: folder.appendingPathComponent("\(name).png")))
    }

    @MainActor
    private func more(_ name: String, row: String) {
        let app = launch(tab: "home")
        tap("shell.phone_more", in: app)
        tap("phone.more.\(row)", in: app)
        shoot(name, app)
    }

    @MainActor
    private func recipe(_ list: String, editor: String) {
        let app = launch(tab: "recipes")
        _ = element("recipe_batch_list.row.recipe:\(Self.recipeID)", in: app).waitForExistence(timeout: 10)
        shoot(list, app)
        tap("recipe_batch_list.row.recipe:\(Self.recipeID)", in: app)
        shoot(editor, app)
    }

    @MainActor
    private func brewDay(_ name: String) {
        let app = launch(tab: "batches")
        tap("recipe_batch_list.row.batch:\(Self.brewingID)", in: app)
        tap("brew_day.open", in: app)
        shoot(name, app)
    }

    @MainActor
    private func fermentation(_ name: String) {
        let app = launch(tab: "batches")
        tap("recipe_batch_list.row.batch:\(Self.fermentingID)", in: app)
        tap("batch.daily.menu", in: app)
        tap("batch.daily.fermentation", in: app)
        shoot(name, app)
    }

    /// The iPhone opens the fermentation readings from a scanned tank code.
    @MainActor
    private func tankFermentation(_ name: String) {
        let app = launch(tab: "home")
        let field = element("scan.code_field", in: app)
        if field.waitForExistence(timeout: 10) {
            field.tap()
            field.typeText("FV-1")
        }
        tap("scan.resolve", in: app)
        tap("scan.short.measure", in: app)
        shoot(name, app)
    }

    /// A pane of the iPad brewing workspace (E01-E10), selected by its row title.
    @MainActor
    private func workspacePane(_ name: String, title: String) {
        let app = launch(tab: "ipad.brewing")
        let row = app.cells.staticTexts[title].firstMatch
        if row.waitForExistence(timeout: 10) {
            row.tap()
        } else {
            XCTFail("No row \(title)\n\(app.debugDescription)")
        }
        shoot(name, app)
    }
}
