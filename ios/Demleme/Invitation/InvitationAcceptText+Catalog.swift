import Foundation

extension InvitationAcceptText {
    /// Text from the shared catalog (`invitation.*` keys).
    static func catalog(locale: KatalogLocale = .device) -> InvitationAcceptText {
        func text(_ key: String) -> String {
            UiText.text("invitation.\(key)", locale: locale)
        }
        return InvitationAcceptText(
            title: text("accept_title"),
            prompt: text("accept_prompt"),
            accept: text("accept_action"),
            accepted: text("accept_done"),
            workspace: text("accept_workspace"),
            member: text("accept_member"),
            role: text("role"),
            retry: text("retry"),
            failure: AccountAccessText.catalog(locale: locale).failure,
            loading: text("accept_loading"),
            expiredTitle: text("accept_expired_title"),
            expiredMessage: text("accept_expired_message"),
            expires: text("accept_expires")
        )
    }
}
