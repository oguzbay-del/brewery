import SwiftUI

/// E48 (pane-ac) on iPhone: the account session list with sign-out of a session, and the
/// link to the account deletion (owner decision of 24.12.2026; it replaces a part of K34).
/// E48 shows the sessions only. The sign-in methods (e-mail link, providers, passkeys) are in the
/// separate E62 row (plan › iPhone kapsamı: "ilk açılış, giriş, hesap"; #1329, K64).
/// The view decodes and shows server data only. `me_sessions_list` and
/// `me_session_revoke` run through `AccountAccessStore.live(api:)`.
struct PhoneE48CompactView: View {
    @State private var store: AccountAccessStore
    private let text: AccountAccessText
    /// `nil` hides the deletion link.
    private let api: APIClient?

    static let deletionIdentifier = "phone.account.deletion"

    init(store: AccountAccessStore, text: AccountAccessText = .catalog(), api: APIClient? = nil) {
        _store = State(initialValue: store)
        self.text = text
        self.api = api
    }

    /// Builds the live store. A missing client configuration gives a store that shows the failure.
    init(makeClient: () throws -> APIClient = { try APIClient() }) {
        self.init(store: Self.liveStore(makeClient: makeClient), api: try? makeClient())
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
        .toolbar {
            if let api {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink {
                        AccountDeletionView(store: .live(api: api))
                    } label: {
                        Label(
                            IPadAccountDeletionLink.title(),
                            systemImage: IPadAccountDeletionLink.systemImage
                        )
                    }
                    .accessibilityIdentifier(Self.deletionIdentifier)
                }
            }
        }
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
