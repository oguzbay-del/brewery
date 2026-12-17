@testable import Demleme
import Testing

struct PhoneScreenScopeHelpTests {
    @Test func notificationInboxIsFullOnPhone() {
        #expect(PhoneScreenScope.mode(for: .e61) == .full)
        #expect(PhoneScreenScope.definition(for: .e61).screen == .e61)
    }

    @Test func notificationInboxUsesTheInboxConceptPanel() {
        #expect(PhoneScreenScope.definition(for: .e61).conceptPanel == "pane-bk")
    }

    @Test func notificationInboxDocumentsListAndActionOperations() {
        #expect(
            PhoneScreenScope.definition(for: .e61).apiDependency ==
                .documented(["notification_list", "notification_action"])
        )
    }

    @Test func notificationInboxHasAnAdapter() {
        #expect(PhoneScreenScope.hasAdapter(for: .e61))
    }

    @Test func signInIsFullOnPhone() {
        #expect(PhoneScreenScope.mode(for: .e62) == .full)
        #expect(PhoneScreenScope.definition(for: .e62).screen == .e62)
    }

    @Test func signInUsesTheIdentityConceptPanel() {
        #expect(PhoneScreenScope.definition(for: .e62).conceptPanel == "pane-gi")
    }

    @Test func signInDocumentsTheAuthAndIdentityOperations() {
        #expect(
            PhoneScreenScope.definition(for: .e62).apiDependency ==
                .documented([
                    "auth_apple_login",
                    "auth_google_login",
                    "auth_email_start",
                    "auth_email_verify",
                    "me_identities_list",
                    "me_identities_link",
                    "me_identities_unlink",
                    "me_passkeys_list",
                    "me_passkeys_delete",
                    "me_passkeys_registration_start",
                    "me_passkeys_registration_finish"
                ])
        )
    }

    @Test func helpAndSupportIsFullOnPhone() {
        #expect(PhoneScreenScope.mode(for: .e63) == .full)
        #expect(PhoneScreenScope.definition(for: .e63).screen == .e63)
    }

    @Test func helpAndSupportUsesTheSupportConceptPanel() {
        #expect(PhoneScreenScope.definition(for: .e63).conceptPanel == "pane-yd")
    }

    @Test func helpAndSupportDocumentsTheSupportOperations() {
        #expect(
            PhoneScreenScope.definition(for: .e63).apiDependency ==
                .documented([
                    "supportrequest_list",
                    "supportrequest_get",
                    "supportrequest_create",
                    "supportrequest_resolve",
                    "supportmessage_create",
                    "supportgrant_create",
                    "supportgrant_revoke",
                    "supportaccess_list"
                ])
        )
    }

    @Test func signInHasAnAdapter() {
        #expect(PhoneScreenScope.hasAdapter(for: .e62))
    }

    @Test func signInOffersNoCompactAction() {
        #expect(!PhoneScreenScope.allows(.completeTodayTask, for: .e62))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e62))
        #expect(!PhoneScreenScope.allows(.startBatch, for: .e62))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e62))
    }

    @Test func helpAndSupportHasAnAdapter() {
        #expect(PhoneScreenScope.hasAdapter(for: .e63))
    }
}
