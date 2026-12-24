import SwiftUI
import UIKit

/// E62 (`pane-gi`, `pane-sec`) for a signed-in user: the account view with the live service and
/// the system sheets. The iPad account route and the iPhone "More" list use it.
struct AccountLinkingScreen: View {
    /// The iPhone shows the sessions on the account row (E48), so this row does not repeat them.
    static let phoneSections: Set<AccountAccessSection> = [.email, .providers, .methods, .passkeys]

    @State private var store: AccountAccessStore
    @State private var ceremonies: SystemSignInCeremonies
    private let sections: Set<AccountAccessSection>

    init(api: APIClient, sections: Set<AccountAccessSection> = Set(AccountAccessSection.allCases)) {
        self.sections = sections
        _store = State(initialValue: AccountAccessStore.live(api: api))
        _ceremonies = State(initialValue: SystemSignInCeremonies())
    }

    /// The providers that this build can link. Google needs a client id.
    static func providers(google: GoogleSignInConfiguration?) -> [SignInProvider] {
        google == nil ? [.apple] : [.apple, .google]
    }

    var body: some View {
        AccountAccessView(
            store: store,
            text: .catalog(),
            emailToken: nil,
            deviceName: nil,
            startProvider: { provider in
                Task { await store.linkProvider(provider, ceremonies: ceremonies) }
            },
            startPasskey: {
                Task { await store.addPasskey(ceremonies: ceremonies, name: UIDevice.current.name) }
            },
            removePasskey: { passkey in
                Task { await store.removePasskey(passkey, ceremonies: ceremonies) }
            },
            sections: sections,
            providers: Self.providers(google: GoogleSignInConfiguration.current())
        )
        .onChange(of: SessionMonitor.shared.identityChanges) {
            Task { await store.reload(sections: sections) }
        }
    }
}
