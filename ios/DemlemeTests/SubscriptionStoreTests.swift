@testable import Demleme
import Foundation
import Testing

@MainActor
@Suite("Subscription store")
struct SubscriptionStoreTests {
    private static func summary(source: String? = nil) -> PhoneSubscriptionSummary {
        PhoneSubscriptionSummary(
            access: "full",
            accessSource: source == nil ? "trial" : "subscription",
            planKey: nil,
            trialEndsAt: Date(timeIntervalSince1970: 1_800_000_000),
            validUntil: nil,
            subscriptions: source.map {
                [PhoneSubscriptionEntry(source: $0, productKey: "home", status: "active", periodEndsAt: nil)]
            } ?? []
        )
    }

    private static func makeStore(
        mode: String = "home",
        permissions: Set<String> = ["billing.manage"],
        source: String? = nil,
        productIDs: [String] = [testProduct.id],
        gateway: FakeStoreGateway = FakeStoreGateway(),
        server: FakeSubscriptionServer = FakeSubscriptionServer()
    ) -> SubscriptionStore {
        let workspace = WorkspaceContext(
            id: subscriptionWorkspaceID.uuidString.lowercased(),
            permissions: permissions,
            mode: mode
        )
        let loaded = Self.summary(source: source)
        return SubscriptionStore(
            productIDs: productIDs,
            gateway: gateway,
            sync: SubscriptionSync(gateway: gateway, server: server),
            loadSummary: { loaded },
            loadWorkspace: { workspace }
        )
    }

    @Test func homeMemberWithPermissionSeesThePurchase() async {
        let store = Self.makeStore()
        await store.load()
        #expect(store.offer == .purchase)
        #expect(store.products == [testProduct])
        #expect(store.showsRestore)
    }

    @Test func businessModeHidesThePurchase() async {
        let store = Self.makeStore(mode: "business")
        await store.load()
        #expect(store.offer == .business)
        #expect(store.products.isEmpty)
        #expect(!store.showsRestore)
    }

    @Test func webSourceHidesThePurchase() async {
        let store = Self.makeStore(source: "web")
        await store.load()
        #expect(store.offer == .webSource)
        #expect(!store.showsRestore)
    }

    @Test func appStoreSourceShowsManageAndNoPurchase() async {
        let store = Self.makeStore(source: "app_store")
        await store.load()
        #expect(store.offer == .appStore)
    }

    @Test func memberWithoutPermissionSeesNoPurchase() async {
        let store = Self.makeStore(permissions: [])
        await store.load()
        #expect(store.offer == .noPermission)
        #expect(!store.showsRestore)
    }

    @Test func noProductIDMeansNoPurchase() async {
        let store = Self.makeStore(productIDs: [])
        await store.load()
        #expect(store.offer == .unavailable)
    }

    @Test func cancelledPurchaseShowsNoError() async {
        let store = Self.makeStore()
        await store.load()
        await store.purchase(testProduct)
        #expect(store.failure == nil)
        #expect(store.notice == nil)
        #expect(store.offer == .purchase)
    }

    @Test func pendingPurchaseShowsTheApprovalNotice() async {
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .pending
        let store = Self.makeStore(gateway: gateway)
        await store.load()
        await store.purchase(testProduct)
        #expect(store.notice == .pending)
        #expect(store.failure == nil)
    }

    @Test func acceptedPurchaseIsShownAsProcessing() async {
        let counter = FinishCounter()
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .success(.verified(testTransaction(finished: counter)))
        let store = Self.makeStore(gateway: gateway)
        await store.load()
        await store.purchase(testProduct)
        #expect(store.notice == .processing)
        #expect(store.offer == .waiting)
        #expect(await counter.total == 1)
    }

    @Test func unverifiedPurchaseIsRefused() async {
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .success(.unverified)
        let server = FakeSubscriptionServer()
        let store = Self.makeStore(gateway: gateway, server: server)
        await store.load()
        await store.purchase(testProduct)
        #expect(store.failure == .unverified)
        #expect(await server.calls.isEmpty)
    }

    @Test func refusedDeliveryStopsASecondPurchaseAndCanBeSentAgain() async {
        let counter = FinishCounter()
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction(finished: counter))]
        let server = FakeSubscriptionServer(errors: [.billingUnavailable])
        let store = Self.makeStore(gateway: gateway, server: server)

        await store.load()
        #expect(store.failure == .billingUnavailable)
        #expect(store.offer == .waiting)
        #expect(store.showsRetry)
        #expect(await counter.total == 0)

        await store.retry()
        #expect(store.failure == nil)
        #expect(await counter.total == 1)
    }

    @Test func restoreWithoutPurchaseSaysSo() async {
        let store = Self.makeStore()
        await store.load()
        await store.restore()
        #expect(store.notice == .nothingToRestore)
    }
}
