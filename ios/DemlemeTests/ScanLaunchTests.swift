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

    @Test func theAppHasTurkishAndEnglishTexts() {
        for language in ["en", "tr"] {
            #expect(Bundle.main.localizations.contains(language))
        }
    }
}
