import Foundation

extension AccountAccessText {
    /// Text from the shared catalog (`account.*` keys). `{name}` placeholders are filled here.
    static func catalog(locale: KatalogLocale = .device) -> AccountAccessText {
        @Sendable func text(_ key: String, _ values: [String: String] = [:]) -> String {
            UiText.text("account.\(key)", values, locale: locale)
        }
        return AccountAccessText(
            title: text("title"),
            emailTitle: text("email_title"),
            emailPrompt: text("email_prompt"),
            emailPlaceholder: text("email_placeholder"),
            sendLink: text("send_link"),
            linkSent: { text("link_sent", ["seconds": String($0)]) },
            methodsTitle: text("methods_title"),
            passkeysTitle: text("passkeys_title"),
            addPasskey: text("add_passkey"),
            linkedMethods: text("linked_methods"),
            verified: text("verified"),
            conflict: { text("conflict", ["providers": $0.joined(separator: ", ")]) },
            remove: text("remove"),
            retry: text("retry"),
            openProvider: { text("open_provider", ["provider": providerName($0, locale: locale)]) },
            providerLabel: { providerName($0, locale: locale) },
            failure: { failureText($0, locale: locale) },
            sessionsTitle: text("sessions_title"),
            noSessions: text("sessions_empty"),
            signOut: text("sign_out"),
            currentSession: text("session_current"),
            ceremonyFailed: text("error_ceremony"),
            signInAgain: text("error_step_up"),
            linkAddHint: text("link_add_hint")
        )
    }

    private static func providerName(_ provider: String, locale: KatalogLocale) -> String {
        UiText.text("account.provider_\(provider)", locale: locale, fallback: provider)
    }

    private static func failureText(_ failure: AccountAccessFailure, locale: KatalogLocale) -> SupportFailureText {
        let key: String
        switch failure {
        case .unauthenticated: key = "error_unauthenticated"
        case .forbidden: key = "error_forbidden"
        case .conflict: key = "error_conflict"
        case .unavailable: key = "error_unavailable"
        }
        return SupportFailureText(
            title: UiText.text("account.\(key)", locale: locale),
            message: UiText.text("account.error_message", locale: locale)
        )
    }
}
