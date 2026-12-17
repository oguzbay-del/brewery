import SwiftUI

/// E48 (pane-ac) on iPhone: the account session list with sign-out of a session.
/// The e-mail link, provider and passkey sections are hidden on iPhone (owner, 15.12.2026).
/// Account deletion is not an iPhone action (issue #1315); iPad and web own it.
/// The view decodes and shows server data only. `me_sessions_list` and
/// `me_session_revoke` run through `AccountAccessStore.live(api:)`.
struct PhoneE48CompactView: View {
    @State private var store: AccountAccessStore
    private let text: AccountAccessText

    init(store: AccountAccessStore, text: AccountAccessText = .catalog()) {
        _store = State(initialValue: store)
        self.text = text
    }

    /// Builds the live store. A missing client configuration gives a store that shows the failure.
    init(makeClient: () throws -> APIClient = { try APIClient() }) {
        self.init(store: Self.liveStore(makeClient: makeClient))
    }

    /// Sections that the phone view passes to `AccountAccessView`.
    static let sections = AccountAccessSection.sessionsOnly

    var body: some View {
        AccountAccessView(
            store: store,
            text: text,
            emailToken: nil,
            deviceName: nil,
            startProvider: nil,
            startPasskey: nil,
            sections: Self.sections
        )
        .accessibilityIdentifier("phone.e48.screen")
    }

    @MainActor
    static func liveStore(makeClient: () throws -> APIClient) -> AccountAccessStore {
        do {
            return AccountAccessStore.live(api: try makeClient())
        } catch {
            return AccountAccessStore(service: UnavailableAccountAccessService(error: error))
        }
    }
}
