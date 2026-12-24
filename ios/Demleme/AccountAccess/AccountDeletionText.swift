import Foundation

/// Text of the account deletion screen. All values come from the shared catalog.
struct AccountDeletionText: Sendable {
    var locale: KatalogLocale = .device

    var title: String { UiText.text("account.delete", locale: locale) }
    var intro: String { UiText.text("account.delete_intro", locale: locale) }
    var pendingTitle: String { UiText.text("account.delete_pending", locale: locale) }
    var requestedAt: String { UiText.text("account.delete_requested_at", locale: locale) }
    var purgeAt: String { UiText.text("account.delete_purge_at", locale: locale) }
    var cancel: String { UiText.text("account.delete_cancel", locale: locale) }
    var confirmTitle: String { UiText.text("account.delete_confirm_title", locale: locale) }
    var confirmBody: String { UiText.text("account.delete_confirm_body", locale: locale) }
    var keep: String { UiText.text("account.delete_keep", locale: locale) }
    var loadFailed: String { UiText.text("account.delete_error_load", locale: locale) }
    var actionFailed: String { UiText.text("account.delete_error_action", locale: locale) }
    var signInAgain: String { UiText.text("account.error_step_up", locale: locale) }
    var ceremonyFailed: String { UiText.text("account.error_ceremony", locale: locale) }
    var retry: String { UiText.text("account.retry", locale: locale) }

    func date(_ value: Date) -> String {
        value.formatted(
            Date.FormatStyle(date: .long, time: .shortened).locale(Locale(identifier: locale.rawValue))
        )
    }

    /// The text of the sign-in screen after the server accepted the request.
    func signedOutNotice(_ deletion: AccountDeletion) -> String {
        UiText.text("account.delete_notice", ["date": date(deletion.purgeAt)], locale: locale)
    }

    func problem(_ problem: AccountDeletionProblem) -> String {
        switch problem {
        case .lastAdmin: UiText.text("account.delete_error_last_admin", locale: locale)
        case .passkeyNeeded: UiText.text("account.delete_error_passkey", locale: locale)
        case .gracePeriodEnded: UiText.text("account.delete_error_grace_ended", locale: locale)
        case .nothingPending: UiText.text("account.delete_error_not_pending", locale: locale)
        }
    }
}
