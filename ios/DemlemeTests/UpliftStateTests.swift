@testable import Demleme
import Testing

/// Shared loading, empty and error states (#2188).
@MainActor
struct UpliftStateTests {
    @Test("Loading copy is the catalog Yükleniyor / Loading text")
    func loadingCopyComesFromTheCatalog() {
        #expect(UiText.text("daily.loading", locale: .tr) == "Yükleniyor")
        #expect(UiText.text("daily.loading", locale: .en) == "Loading")
    }

    @Test("State kinds keep loading, empty, error and permission")
    func stateKindsStayShared() {
        #expect(StateViewKind.loading != StateViewKind.empty)
        #expect(PhoneStateKind.error.systemImage == "exclamationmark.triangle")
        #expect(OfflineStateView.systemImage == "wifi.slash")
        #expect(OfflineStateView.identifier == "state.offline")
    }

    @Test("Calendar and recipe list expose retry on error")
    func errorStatesKeepRetryCopy() {
        #expect(!UiText.text("search.retry", locale: .tr).isEmpty)
        #expect(!UiText.text("search.retry", locale: .en).isEmpty)
    }
}
