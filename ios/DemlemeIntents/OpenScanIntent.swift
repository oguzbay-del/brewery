import AppIntents
import Observation

/// Opens the scan screen (#391, E24 `pane-sh`). Siri, Spotlight, the Action button and the
/// Control Center control use it. The app and the widget extension both compile this file; with
/// `openAppWhenRun` the system runs `perform()` in the app.
///
/// The intent only opens the app. It reads and writes nothing: a status change needs the card on
/// the screen and the server permission check. Without a session the app shows the sign-in gate.
///
/// The titles are keys of `Localizable.strings`: App Intents reads them at build time, so they
/// cannot come from `UiText`. `ios/scripts/validate.py` checks them against the text catalog.
struct OpenScanIntent: AppIntent {
    static let title: LocalizedStringResource = "shortcut.scan_title"
    static let openAppWhenRun = true

    @MainActor
    func perform() async throws -> some IntentResult {
        ScanLaunch.shared.request()
        return .result()
    }
}

/// A request to show the scan screen. It stays until the app shell takes it, so a request that
/// starts the app is not lost.
@MainActor
@Observable
final class ScanLaunch {
    static let shared = ScanLaunch()

    private(set) var isPending = false

    func request() {
        isPending = true
    }

    /// True one time for each request.
    func take() -> Bool {
        defer { isPending = false }
        return isPending
    }
}
