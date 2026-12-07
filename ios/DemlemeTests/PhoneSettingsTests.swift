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
}
