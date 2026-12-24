import SwiftUI

/// The questions and notices of the e-mail sign-in link (E62): ask before a link replaces the
/// session, offer to add the address to the account, and tell about the same address on
/// another account.
struct SignInLinkConfirmation: ViewModifier {
    let store: AccountAccessStore?
    let onConfirm: (_ token: String) -> Void
    let onAdd: (_ token: String) -> Void

    func body(content: Content) -> some View {
        content
            .alert(
                UiText.text("account.link_confirm_title"),
                isPresented: isAsking,
                presenting: store?.pendingLinkToken
            ) { token in
                if store?.canAddPendingEmail == true {
                    Button(UiText.text("account.link_confirm_add")) { onAdd(token) }
                }
                Button(UiText.text("account.link_confirm_action")) { onConfirm(token) }
                Button(UiText.text("account.link_confirm_cancel"), role: .cancel) {}
            } message: { _ in
                Text(UiText.text(
                    store?.canAddPendingEmail == true ? "account.link_confirm_add_body" : "account.link_confirm_body"
                ))
            }
            .alert(
                Self.title(of: store?.emailLinkOutcome),
                isPresented: hasOutcome,
                presenting: store?.emailLinkOutcome
            ) { _ in
                Button(UiText.text("account.hint_close"), role: .cancel) {}
            } message: { outcome in
                Text(Self.message(of: outcome))
            }
            .alert(
                UiText.text("account.hint_title"),
                isPresented: hasHint,
                presenting: store?.accountHint
            ) { _ in
                Button(UiText.text("account.hint_close"), role: .cancel) {}
            } message: { providers in
                Text(Self.hint(providers))
            }
    }

    private var isAsking: Binding<Bool> {
        Binding(
            get: { store?.pendingLinkToken != nil },
            set: { presented in
                if !presented { store?.discardPendingLink() }
            }
        )
    }

    private var hasOutcome: Binding<Bool> {
        Binding(
            get: { store?.emailLinkOutcome != nil },
            set: { presented in
                if !presented { store?.dismissEmailLinkOutcome() }
            }
        )
    }

    private var hasHint: Binding<Bool> {
        Binding(
            get: { store?.accountHint != nil },
            set: { presented in
                if !presented { store?.dismissAccountHint() }
            }
        )
    }

    static func title(of outcome: EmailLinkOutcome?, locale: KatalogLocale = .device) -> String {
        if case .added = outcome { return UiText.text("account.link_added_title", locale: locale) }
        return UiText.text("account.link_add_failed_title", locale: locale)
    }

    static func message(of outcome: EmailLinkOutcome, locale: KatalogLocale = .device) -> String {
        switch outcome {
        case let .added(email): UiText.text("account.link_added", ["email": email], locale: locale)
        case .inUse: UiText.text("account.error_conflict", locale: locale)
        case .expired: UiText.text("account.error_link_expired", locale: locale)
        case .signInAgain: UiText.text("account.error_step_up", locale: locale)
        case .failed: UiText.text("account.error_ceremony", locale: locale)
        }
    }

    static func hint(_ providers: [String], locale: KatalogLocale = .device) -> String {
        let names = providers.map { UiText.text("account.provider_\($0)", locale: locale, fallback: $0) }
        return UiText.text("account.hint_body", ["providers": names.joined(separator: ", ")], locale: locale)
    }
}
