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

/// One summary that a test uses.
private func sampleSummary() -> PhoneSubscriptionSummary {
    PhoneSubscriptionSummary(
        access: "full",
        accessSource: "subscription",
        planKey: "home",
        trialEndsAt: Date(timeIntervalSince1970: 1_800_000_000),
        validUntil: nil,
        subscriptions: []
    )
}

@Suite("Phone settings subscription")
struct PhoneSubscriptionTests {
    @Test func sectionHasOnlyTheReloadControl() {
        #expect(PhoneSubscriptionSection.controlIdentifiers == ["phone.settings.subscription.reload"])
    }

    @Test func sectionHasNoPurchaseControl() {
        for identifier in PhoneSubscriptionSection.identifiers {
            #expect(!identifier.contains("purchase"))
            #expect(!identifier.contains("buy"))
            #expect(!identifier.contains("subscribe"))
            #expect(!identifier.contains("checkout"))
        }
    }

    @Test func unconfiguredLoaderReportsNotConfigured() async {
        await #expect(throws: PhoneSubscriptionError.notConfigured) {
            try await PhoneSubscriptionLoader.unconfigured()
        }
    }

    @Test func accessTextComesFromTheCatalog() {
        #expect(PhoneSubscriptionText.access("full") == UiText.text("subscription.access_full"))
        #expect(
            PhoneSubscriptionText.access("read_only")
                == UiText.text("subscription.access_read_only")
        )
    }

    @Test func unknownServerValueIsShownAsTheServerSentIt() {
        #expect(PhoneSubscriptionText.access("trial_access") == "trial_access")
        #expect(PhoneSubscriptionText.status("paused") == "paused")
        #expect(PhoneSubscriptionText.accessSource("gift") == "gift")
    }

    @Test func planWithoutValueUsesTheCatalogText() {
        #expect(PhoneSubscriptionText.plan(nil) == UiText.text("subscription.plan_none"))
        #expect(PhoneSubscriptionText.plan("home") == UiText.text("subscription.plan_home"))
        #expect(
            PhoneSubscriptionText.plan("business") == UiText.text("subscription.plan_business")
        )
    }

    @Test func loadedStateKeepsTheServerValues() {
        let summary = PhoneSubscriptionSummary(
            access: "read_only",
            accessSource: "none",
            planKey: nil,
            trialEndsAt: Date(timeIntervalSince1970: 1_800_000_000),
            validUntil: nil,
            subscriptions: []
        )
        #expect(PhoneSubscriptionState.loaded(summary) == .loaded(summary))
        #expect(PhoneSubscriptionState.loaded(summary) != .failed)
    }

    @Test func mappingCopiesTheServerValues() throws {
        let json = """
        {
          "access": "full",
          "access_source": "subscription",
          "plan_key": "home",
          "seats": 1,
          "trial_ends_at": "2027-01-15T12:00:00Z",
          "valid_until": null,
          "subscriptions": [
            {
              "source": "web",
              "product_key": "plan.home.monthly",
              "status": "active",
              "period_ends_at": "2027-02-15T12:00:00Z"
            }
          ]
        }
        """
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let state = try decoder.decode(
            Components.Schemas.SubscriptionState.self,
            from: Data(json.utf8)
        )
        let trialEnd = try #require(
            ISO8601DateFormatter().date(from: "2027-01-15T12:00:00Z")
        )
        let periodEnd = try #require(
            ISO8601DateFormatter().date(from: "2027-02-15T12:00:00Z")
        )
        let summary = PhoneSubscriptionSummary(state)
        #expect(summary.access == "full")
        #expect(summary.accessSource == "subscription")
        #expect(summary.planKey == "home")
        #expect(summary.trialEndsAt == trialEnd)
        #expect(summary.validUntil == nil)
        #expect(
            summary.subscriptions == [
                PhoneSubscriptionEntry(
                    source: "web",
                    productKey: "plan.home.monthly",
                    status: "active",
                    periodEndsAt: periodEnd
                )
            ]
        )
    }

    @Test func serverReturnsTheSummaryForOk() async throws {
        let summary = sampleSummary()
        let load = PhoneSubscriptionLoader.server { .summary(summary) }
        let value = try await load()
        #expect(value == summary)
    }

    @Test func serverThrowsForADeclaredError() async {
        let load = PhoneSubscriptionLoader.server { .declaredError(.notFound) }
        await #expect(throws: PhoneSubscriptionError.notFound) {
            try await load()
        }
    }

    @Test func serverThrowsForAnUndocumentedStatus() async {
        let load = PhoneSubscriptionLoader.server { .undocumented(418) }
        await #expect(throws: PhoneSubscriptionError.unexpectedStatus(418)) {
            try await load()
        }
    }

    @Test func serverPassesThroughAThrownError() async {
        let load = PhoneSubscriptionLoader.server {
            throw PhoneSubscriptionError.unexpectedStatus(502)
        }
        await #expect(throws: PhoneSubscriptionError.unexpectedStatus(502)) {
            try await load()
        }
    }

    @Test func loadingMovesToLoadedWhenTheLoaderReturns() async {
        let summary = sampleSummary()
        #expect(PhoneSubscriptionState.loading != .loaded(summary))
        let state = await PhoneSubscriptionState.resolve { summary }
        #expect(state == .loaded(summary))
    }

    @Test func loadingMovesToFailedWhenTheLoaderThrows() async {
        #expect(PhoneSubscriptionState.loading != .failed)
        let state = await PhoneSubscriptionState.resolve {
            throw PhoneSubscriptionError.notConfigured
        }
        #expect(state == .failed)
    }
}

@Suite("Phone settings subscription scope")
struct PhoneSubscriptionScopeTests {
    @Test func e35IsAFullSubscriptionScreen() {
        let definition = PhoneScreenScope.definition(for: .e35)

        #expect(definition.screen == .e35)
        #expect(definition.conceptPanel == "pane-sub")
        #expect(definition.mode == .full)
        // E35 reads `subscription_get` only. It has no write operation.
        #expect(definition.apiDependency == .documented(["subscription_get"]))
        #expect(PhoneScreenScope.hasAdapter(for: .e35))
    }
}
