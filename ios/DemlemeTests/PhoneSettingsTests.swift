@testable import Demleme
import Foundation
import SwiftUI
import Testing

struct PhoneAppearanceTests {
    @Test func storedDarkModeUsesDarkColorScheme() {
        let appearance = PhoneAppearance(storedValue: "dark")
        #expect(appearance == .dark)
        #expect(appearance.preferredColorScheme == .dark)
    }

    @Test func systemModeKeepsTheSystemColorScheme() {
        let appearance = PhoneAppearance(storedValue: "system")
        #expect(appearance == .system)
        #expect(appearance.preferredColorScheme == nil)
    }

    @Test func unknownStoredValueFallsBackToSystem() {
        let appearance = PhoneAppearance(storedValue: "invalid")
        #expect(appearance == .system)
        #expect(appearance.preferredColorScheme == nil)
    }
}

struct PhoneNotificationPreferencesTests {
    @Test func saveBodyCarriesTheQuietHours() throws {
        let preferences = PhoneNotificationPreferences(
            timeZone: "Europe/Istanbul",
            pushEnabled: true,
            emailEnabled: false,
            dailySummary: true,
            summaryTime: "08:30",
            quietStart: "22:00",
            quietEnd: "07:00"
        )

        let data = try PhoneNotificationPreferencesBody(preferences: preferences).jsonBody()
        let body = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(body["timezone"] as? String == "Europe/Istanbul")
        #expect(body["push_enabled"] as? Bool == true)
        #expect(body["email_enabled"] as? Bool == false)
        #expect(body["daily_summary"] as? Bool == true)
        #expect(body["summary_time"] as? String == "08:30")
        #expect(body["quiet_start"] as? String == "22:00")
        #expect(body["quiet_end"] as? String == "07:00")
        #expect((body["clear_quiet_hours"] as? Bool) == nil)
        // The body holds the seven preference keys only: no other field is sent.
        #expect(body.keys.count == 7)
    }

    @Test func removingTheQuietHoursSendsTheClearFlag() throws {
        var preferences = PhoneNotificationPreferences.placeholder()
        preferences.quietStart = nil
        preferences.quietEnd = nil
        #expect(preferences.clearsQuietHours)

        let data = try PhoneNotificationPreferencesBody(
            preferences: preferences,
            clearQuietHours: preferences.clearsQuietHours
        ).jsonBody()
        let body = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])

        #expect(body["clear_quiet_hours"] as? Bool == true)
        #expect((body["quiet_start"] as? String) == nil)
        #expect((body["quiet_end"] as? String) == nil)
    }

    @Test func halfQuietHoursAreDetected() {
        var preferences = PhoneNotificationPreferences.placeholder()
        preferences.quietStart = "22:00"
        preferences.quietEnd = nil
        #expect(preferences.hasHalfQuietHours)
        #expect(!preferences.clearsQuietHours)
    }

    @Test func e57IsAShortActionScreen() {
        let definition = PhoneScreenScope.definition(for: .e57)

        #expect(definition.screen == .e57)
        #expect(definition.conceptPanel == "pane-nt")
        #expect(definition.mode == .shortActions)
        #expect(
            definition.apiDependency
                == .documented(["notificationpreference_get", "notificationpreference_put"])
        )
        #expect(PhoneScreenScope.hasAdapter(for: .e57))
    }
}
