@testable import Demleme
import Foundation
import Testing

@MainActor
struct ScanLaunchTests {
    @Test func aRequestIsTakenOneTime() {
        let launch = ScanLaunch()
        #expect(!launch.take())

        launch.request()

        #expect(launch.isPending)
        #expect(launch.take())
        #expect(!launch.isPending)
        #expect(!launch.take())
    }

    @Test func theIntentOpensTheAppAndAsksForTheScanScreen() async throws {
        #expect(OpenScanIntent.openAppWhenRun)

        _ = try await OpenScanIntent().perform()

        // The app shell of the test host can take the request only after this test yields.
        #expect(ScanLaunch.shared.take())
    }

    private func gate(pending: Bool = true, ready: Bool = true, off: Bool = false) -> ScanGate {
        ScanGate(isPending: pending, isShellReady: ready, isModuleOff: off)
    }

    @Test func showsTheScanScreenWhenNothingCoversTheShell() {
        #expect(gate().decide(isShown: false, isCovered: false) == .present)
    }

    @Test func keepsTheRequestUnderACoverOrASheet() {
        #expect(gate().decide(isShown: false, isCovered: true) == .wait)
    }

    @Test func keepsTheRequestBehindTheSignInGate() {
        #expect(gate(ready: false).decide(isShown: false, isCovered: false) == .wait)
    }

    @Test func dropsARequestThatCannotShowAnotherScreen() {
        #expect(gate().decide(isShown: true, isCovered: true) == .drop)
        #expect(gate(off: true).decide(isShown: false, isCovered: false) == .drop)
        #expect(gate(pending: false).decide(isShown: false, isCovered: false) == .wait)
    }

    /// The scan screen of a request is new. The screen below keeps its typed code.
    @Test func theScanCoverKeepsTheCodeOfTheHomeScreen() {
        let home = ScanStore(service: FixtureScanService(granted: []))
        home.manualCode = "FV-1"

        let cover = home.fresh()

        #expect(cover.manualCode.isEmpty)
        #expect(home.manualCode == "FV-1")
    }

    @Test func theAppHasTurkishAndEnglishTexts() {
        for language in ["en", "tr"] {
            #expect(Bundle.main.localizations.contains(language))
        }
    }
}
