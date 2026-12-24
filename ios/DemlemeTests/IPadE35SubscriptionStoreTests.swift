@testable import Demleme
import Foundation
import Testing

@MainActor
struct IPadE35SubscriptionStoreTests {
    private static let summary = PhoneSubscriptionSummary(
        access: "full",
        accessSource: "subscription",
        planKey: "home",
        trialEndsAt: Date(timeIntervalSince1970: 1_800_000_000),
        validUntil: nil,
        subscriptions: []
    )

    @Test("The store keeps the values of subscription_get")
    func loadKeepsServerValues() async {
        let summary = Self.summary
        let store = IPadE35SubscriptionStore(loader: PhoneSubscriptionLoader.server { .summary(summary) })
        #expect(store.state == .loading)
        await store.load()
        #expect(store.state == .loaded(summary))
    }

    @Test("A declared error of subscription_get shows the failed state")
    func loadFailure() async {
        let store = IPadE35SubscriptionStore(
            loader: PhoneSubscriptionLoader.server { .declaredError(.serverError) }
        )
        await store.load()
        #expect(store.state == .failed)
    }

    @Test("The E35 route is in the workspace section with a title in each language")
    func route() {
        let route = IPadRoute.subscription
        #expect(route.screenKeys == "E35")
        #expect(route.section == .workspace)
        #expect(route.moduleID == nil)
        #expect(!route.ownsNavigation)
        #expect(route.title(locale: .en) == UiText.text("subscription.title", locale: .en))
        #expect(route.title(locale: .tr) == "Abonelik")
    }
}
