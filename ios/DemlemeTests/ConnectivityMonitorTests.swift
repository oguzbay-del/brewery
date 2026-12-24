@testable import Demleme
import Network
import Testing

@MainActor
struct ConnectivityMonitorTests {
    @Test("Only an unsatisfied path is offline")
    func pathStates() {
        let monitor = ConnectivityMonitor()
        #expect(!monitor.isOffline)
        monitor.update(.unsatisfied)
        #expect(monitor.isOffline)
        monitor.update(.requiresConnection)
        #expect(!monitor.isOffline)
        monitor.update(.unsatisfied)
        monitor.update(.satisfied)
        #expect(!monitor.isOffline)
    }

    @Test("The offline texts are in the catalog", arguments: KatalogLocale.allCases)
    func texts(locale: KatalogLocale) {
        #expect(UiText.text("offline.title", locale: locale) != "offline.title")
        #expect(UiText.text("offline.message", locale: locale) != "offline.message")
    }
}
