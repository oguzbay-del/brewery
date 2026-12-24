@testable import Demleme
import Testing

struct PhoneScreenScopeE48Tests {
    @Test func accountViewHasSessionAndDeletionOperations() {
        let definition = PhoneScreenScope.definition(for: .e48)
        #expect(definition.screen == .e48)
        #expect(definition.conceptPanel == "pane-ac")
        #expect(definition.mode == .readOnly)
        #expect(definition.apiDependency == .documented([
            "me_sessions_list", "me_session_revoke",
            "account_deletion_get", "account_deletion_request", "account_deletion_cancel"
        ]))
        #expect(PhoneScreenScope.hasAdapter(for: .e48))
    }

    @Test func accountViewOffersNoPhoneAction() {
        #expect(!PhoneScreenScope.allows(.editToday, for: .e48))
        #expect(!PhoneScreenScope.allows(.recordPackaging, for: .e48))
        #expect(!PhoneScreenScope.allows(.startBatch, for: .e48))
    }

    @Test func catalogTextHasNoBlankOrKeyValues() {
        for locale in KatalogLocale.allCases {
            let text = AccountAccessText.catalog(locale: locale)
            let values = [
                text.title, text.emailTitle, text.emailPrompt, text.emailPlaceholder, text.sendLink,
                text.methodsTitle, text.passkeysTitle, text.addPasskey, text.linkedMethods, text.verified,
                text.remove, text.retry, text.sessionsTitle, text.noSessions, text.signOut, text.currentSession
            ]
            for value in values {
                #expect(!value.isEmpty)
                #expect(!value.hasPrefix("account."))
            }
        }
    }

    @Test func catalogTextFillsPlaceholders() {
        let text = AccountAccessText.catalog(locale: .en)
        #expect(text.linkSent(300) == "Link sent. Valid for 300 seconds.")
        #expect(text.openProvider("apple") == "Continue with Apple")
        #expect(text.providerLabel("passkey") == "passkey")
        #expect(text.conflict(["apple", "google"]) == "Conflicting methods: apple, google")
    }

    @Test func catalogFailureTextCoversEveryFailure() {
        let text = AccountAccessText.catalog(locale: .en)
        let failures: [AccountAccessFailure] = [
            .unauthenticated(requestID: nil),
            .forbidden(requestID: nil),
            .conflict(requestID: nil),
            .unavailable(requestID: nil)
        ]
        let titles = failures.map { text.failure($0).title }
        #expect(Set(titles).count == failures.count)
        #expect(titles.allSatisfy { !$0.hasPrefix("account.") })
    }

    @MainActor
    @Test func missingClientGivesAFailureStoreNotACrash() async {
        struct NoClient: Error {}
        let store = PhoneE48CompactView.liveStore(makeClient: { throw NoClient() })
        await store.loadMethods()
        #expect(store.failure == .unavailable(requestID: nil))
        #expect(store.sessions.isEmpty)
    }

    @Test func phoneViewShowsSessionsOnly() {
        #expect(PhoneE48CompactView.sections == [.sessions])
        #expect(!PhoneE48CompactView.sections.contains(.email))
        #expect(!PhoneE48CompactView.sections.contains(.providers))
        #expect(!PhoneE48CompactView.sections.contains(.methods))
        #expect(!PhoneE48CompactView.sections.contains(.passkeys))
    }

    @Test func defaultSectionsShowEveryBlock() {
        #expect(Set(AccountAccessSection.allCases).count == 5)
        #expect(AccountAccessSection.sessionsOnly.isSubset(of: Set(AccountAccessSection.allCases)))
        #expect(AccountAccessSection.methods.needsMethods)
        #expect(AccountAccessSection.passkeys.needsMethods)
        #expect(!AccountAccessSection.sessions.needsMethods)
    }
}
