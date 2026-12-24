import AppIntents

/// The Siri phrases of the app (#391). The English phrases are the keys of
/// `AppShortcuts.strings`; that file holds the Turkish phrases.
struct ScanShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: OpenScanIntent(),
            phrases: [
                "Scan keg in \(.applicationName)",
                "Open scan in \(.applicationName)",
            ],
            shortTitle: "shortcut.scan_title",
            systemImageName: "qrcode.viewfinder"
        )
    }
}
