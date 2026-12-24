import Foundation

extension InvitationAcceptText {
    /// Text from the shared catalog (`invitation.*` keys). Without `showsPinStep` the PIN texts
    /// stay empty, so the step is hidden (the iPhone, PhoneScreenScope E64).
    static func catalog(locale: KatalogLocale = .device, showsPinStep: Bool = false) -> InvitationAcceptText {
        func text(_ key: String) -> String {
            UiText.text("invitation.\(key)", locale: locale)
        }
        var value = InvitationAcceptText(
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
        if showsPinStep {
            value.pinLabel = text("pin_label")
            value.pinHint = text("pin_hint")
            value.pinSave = text("pin_save")
            value.pinInvalid = text("pin_invalid")
            value.pinSaved = text("pin_saved")
            value.pinDenied = text("pin_denied")
            value.pinError = text("pin_error")
        }
        return value
    }
}
