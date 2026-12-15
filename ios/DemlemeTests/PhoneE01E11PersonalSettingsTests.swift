@testable import Demleme
import Testing

extension PhoneE01E11ScopeTests {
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
