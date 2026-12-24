import SwiftUI

/// Asks before an e-mail sign-in link replaces the session that the app has now.
struct SignInLinkConfirmation: ViewModifier {
    let store: AccountAccessStore?
    let onConfirm: (_ token: String) -> Void

    func body(content: Content) -> some View {
        content.alert(
            UiText.text("account.link_confirm_title"),
            isPresented: isPresented,
            presenting: store?.pendingLinkToken
        ) { token in
            Button(UiText.text("account.link_confirm_action")) { onConfirm(token) }
            Button(UiText.text("account.link_confirm_cancel"), role: .cancel) {}
        } message: { _ in
            Text(UiText.text("account.link_confirm_body"))
        }
    }

    private var isPresented: Binding<Bool> {
        Binding(
            get: { store?.pendingLinkToken != nil },
            set: { presented in
                if !presented { store?.discardPendingLink() }
            }
        )
    }
}
