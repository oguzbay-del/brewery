@testable import Demleme
import Testing

struct PhoneE01E11ScopeTests {
    @Test func packageOwnsOnlyTheAssignedKeys() {
        #expect(
            PhoneE01E11Key.allCases.map(\.rawValue)
                == ["e01", "e03", "e04", "e05", "e06", "e07", "e08", "e09", "e10", "e11"]
        )
    }

    @Test func conceptPanelsMatchTheScreenMatrix() {
        let panels = PhoneE01E11Key.allCases.map(\.conceptPanelID)
        #expect(
            panels == [
                "pane-wiz", "pane-tl", "pane-bd", "pane-pp", "pane-fe",
                "pane-inv", "pane-st", "pane-pr", "pane-ob", "pane-rl",
            ]
        )
    }

    @Test func modeScopeMatchesTheIPhonePlan() {
        #expect(PhoneE01E11Key.e01.scope(in: .home) == .full)
        #expect(PhoneE01E11Key.e01.scope(in: .business) == .unavailable)
        #expect(PhoneE01E11Key.e09.scope(in: .home) == .unavailable)
        #expect(PhoneE01E11Key.e09.scope(in: .business) == .readOnly)
        #expect(PhoneE01E11Key.e10.scope(in: .home) == .full)
        #expect(PhoneE01E11Key.e10.scope(in: .business) == .full)
    }

    @Test func readOnlyScreensExposeNoMutationActions() {
        for screen in [PhoneE01E11Key.e03, .e06, .e09] {
            #expect(screen.allowedActions.isEmpty)
        }
    }

    @Test func shortActionsRemainWithinThePlanAllowlist() {
        #expect(
            PhoneE01E11Key.e04.allowedActions
                == [.completeStep, .recordMeasurement]
        )
        #expect(
            PhoneE01E11Key.e05.allowedActions
                == [.scanDocument, .completeStep]
        )
        #expect(
            PhoneE01E11Key.e07.allowedActions
                == [.receiveStock, .countStock, .toggleShoppingItem]
        )
    }

    @Test func homeExceptionsUseOnlyDocumentedOperations() {
        #expect(
            PhoneE01E11Key.e01.apiOperations
                == [
                    "recipe_create", "equipment_list", "style_guide_list",
                    "style_list", "batch_create",
                ]
        )
        #expect(
            PhoneE01E11Key.e10.apiOperations
                == [
                    "auth_apple_login",
                    "auth_apple_callback",
                    "auth_google_login",
                    "auth_google_callback",
                    "auth_email_start",
                    "auth_email_verify",
                    "auth_nonce_create",
                    "me_session_get",
                    "invitations_accept",
                    "equipment_list",
                    "equipment_wizard",
                    "batch_create",
                ]
        )
    }

    @Test func everyScreenUsesKnownGeneratedApiOperations() {
        let operationIDs = Set(PhoneE01E11Key.allCases.flatMap(\.apiOperations))
        #expect(operationIDs.contains("brewdaypackage_latest"))
        #expect(operationIDs.contains("scanned_document_complete"))
        #expect(operationIDs.contains("stock_receive"))
        #expect(operationIDs.contains("settings_update"))
        #expect(operationIDs.contains("vessels_list"))
    }

    @Test func compactAdapterFiltersActionsAndModes() {
        let presentation = PhoneE01E11Presentation(
            screen: .e01,
            title: "Recipe wizard",
            fields: [],
            actions: [
                PhoneE01E11ActionItem(action: .startRecipeWizard, label: "Start"),
                PhoneE01E11ActionItem(action: .receiveStock, label: "Receive"),
            ]
        )

        #expect(
            presentation.allowedActions(in: .home).map(\.action)
                == [.startRecipeWizard]
        )
        #expect(presentation.allowedActions(in: .business).isEmpty)
    }

    @Test func personalSettingsDoNotExposeWorkspaceAdministration() {
        #expect(PhoneE01E11Key.e08.scope(in: .home) == .personalSettings)
        #expect(PhoneE01E11Key.e08.scope(in: .business) == .personalSettings)
        #expect(
            PhoneE01E11Key.e08.allowedActions
                == [.changeAppearance, .manageNotifications]
        )
    }

    @Test func personalSettingsScopeIsPersonalInEachMode() {
        for mode in [PhoneE01E11Mode.home, .business] {
            #expect(PhoneE01E11Key.e08.scope(in: mode) == .personalSettings)
        }
        #expect(
            PhoneE01E11Key.e08.apiOperations == ["settings_get", "settings_update"]
        )
    }

    @Test func personalSettingsPresentationShowsOnlyNotificationsAndAppearance() {
        let presentation = PhoneE01E11Presentation.personalSettings(
            title: "Settings",
            notifications: PhoneE01E11Field(
                id: "notifications",
                label: "Notifications",
                value: "On"
            ),
            appearance: PhoneE01E11Field(
                id: "appearance",
                label: "Appearance",
                value: "System"
            ),
            notificationsActionLabel: "Manage notifications",
            appearanceActionLabel: "Change appearance"
        )

        #expect(presentation.screen == .e08)
        #expect(presentation.fields.map(\.id) == ["notifications", "appearance"])

        let personalActions: [PhoneE01E11Action] = [.changeAppearance, .manageNotifications]
        #expect(presentation.allowedActions(in: .home).map(\.action) == personalActions)
        #expect(presentation.allowedActions(in: .business).map(\.action) == personalActions)
        #expect(
            Set(presentation.allowedActions(in: .business).map(\.action))
                == PhoneE01E11Key.e08.allowedActions
        )
    }
}
