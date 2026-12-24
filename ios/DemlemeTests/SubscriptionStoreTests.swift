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

    private nonisolated static func context(
        id: UUID = subscriptionWorkspaceID,
        mode: String = "home",
        permissions: Set<String> = ["billing.manage"]
    ) -> WorkspaceContext {
        WorkspaceContext(id: id.uuidString.lowercased(), permissions: permissions, mode: mode)
    }

    private static func makeStore(
        mode: String = "home",
        permissions: Set<String> = ["billing.manage"],
        source: String? = nil,
        laterSources: [String?] = [],
        productIDs: [String] = [testProduct.id],
        gateway: FakeStoreGateway = FakeStoreGateway(),
        server: any SubscriptionServer = FakeSubscriptionServer(),
        laterReads: [WorkspaceContext?] = []
    ) -> SubscriptionStore {
        let first = context(mode: mode, permissions: permissions)
        let reads = WorkspaceReads([first] + laterReads)
        let summaries = SummaryReads(([source] + laterSources).map { Self.summary(source: $0) })
        return SubscriptionStore(
            productIDs: productIDs,
            gateway: gateway,
            sync: SubscriptionSync(gateway: gateway, server: server),
            loadSummary: { try await summaries.next() },
            loadWorkspace: { try await reads.next() }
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

    @Test func subscriptionOfAnotherWorkspaceStopsThePurchase() async {
        var gateway = FakeStoreGateway()
        gateway.owned = [.verified(testTransaction(token: otherWorkspaceID))]
        gateway.purchaseResult = .pending
        let store = Self.makeStore(gateway: gateway)
        await store.load()
        await store.purchase(testProduct)
        #expect(store.failure == .otherWorkspace)
        #expect(store.notice == nil)
    }

    @Test func purchaseThatBelongsElsewhereShowsAResult() async {
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .success(.verified(testTransaction(token: otherWorkspaceID)))
        let store = Self.makeStore(gateway: gateway)
        await store.load()
        await store.purchase(testProduct)
        #expect(store.notice == .otherWorkspace)
    }

    @Test func refusedRestoreOfAnotherWorkspaceIsNotNothingFound() async {
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction(token: otherWorkspaceID))]
        let server = FakeSubscriptionServer(errors: [.paidElsewhere, .paidElsewhere])
        let store = Self.makeStore(gateway: gateway, server: server)
        await store.load()
        await store.restore()
        #expect(store.failure == .paidElsewhere)
        #expect(store.notice == nil)
    }

    @Test(arguments: [
        (WorkspaceContext?.none, SubscriptionFailure.unconfirmed),
        (SubscriptionStoreTests.context(id: otherWorkspaceID), .stateChanged),
        (SubscriptionStoreTests.context(mode: "business"), .stateChanged),
        (SubscriptionStoreTests.context(permissions: []), .stateChanged),
    ])
    func purchaseReadsTheWorkspaceAgain(later: WorkspaceContext?, expected: SubscriptionFailure) async {
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .pending
        let store = Self.makeStore(gateway: gateway, laterReads: [later])
        await store.load()
        await store.purchase(testProduct)
        #expect(store.failure == expected)
        #expect(store.notice == nil)
    }

    @Test func expiredTransactionDoesNotShowProcessing() async {
        var gateway = FakeStoreGateway()
        let expired = testTransaction(expiresAt: Date(timeIntervalSince1970: 0))
        gateway.waiting = [.verified(expired)]
        let store = Self.makeStore(gateway: gateway)
        await store.load()
        #expect(store.notice == nil)
        #expect(store.offer == .purchase)
    }

    @Test func noPurchaseWhileAResendRuns() async {
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction(token: otherWorkspaceID))]
        let server = GatedSubscriptionServer()
        let store = Self.makeStore(gateway: gateway, server: server)
        let first = Task { await store.load() }
        await server.waitForSend()
        await server.release()
        await first.value
        #expect(store.offer == .purchase)

        let second = Task { await store.load() }
        await server.waitForSend()
        #expect(store.offer == .waiting)
        await server.release()
        await second.value
        #expect(store.offer == .purchase)
    }

    @Test func pendingPurchaseWaitsUntilTheListenerDeliversIt() async {
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .pending
        let store = Self.makeStore(gateway: gateway)
        await store.load()
        await store.purchase(testProduct)
        #expect(store.offer == .waiting)
        #expect(store.showsRefresh)
        await store.received(.accepted(workspace: subscriptionWorkspaceID, grantsAccess: true))
        #expect(store.notice == .processing)
    }

    @Test func permanentFailureAsksForSupportWithoutRetry() async {
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction())]
        let store = Self.makeStore(gateway: gateway, server: FakeSubscriptionServer(errors: [.refused]))
        await store.load()
        #expect(store.failure == .refused)
        #expect(!store.showsRetry)
        #expect(store.offer == .waiting)
    }
}

extension SubscriptionStoreTests {
    @Test func refreshSendsARefusedTransactionAgain() async {
        let counter = FinishCounter()
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction(finished: counter))]
        let store = Self.makeStore(gateway: gateway, server: FakeSubscriptionServer(errors: [.forbidden]))
        await store.load()
        #expect(store.failure == .forbidden)
        #expect(store.showsRefresh)

        await store.refresh()
        #expect(store.failure == nil)
        #expect(await counter.total == 1)
    }

    @Test func messageAboutAPaymentStaysAfterAReload() async {
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .success(.verified(testTransaction(token: otherWorkspaceID)))
        let store = Self.makeStore(gateway: gateway, server: FakeSubscriptionServer(errors: [.paidElsewhere]))
        await store.load()
        await store.purchase(testProduct)
        #expect(store.failure == .paidElsewhere)
        #expect(!store.showsRetry)

        await store.reload()
        #expect(store.failure == .paidElsewhere)
    }

    @Test func failedWorkspaceReadKeepsTheOldWorkspace() async {
        let store = Self.makeStore(laterReads: [nil])
        await store.load()
        await store.reload()
        #expect(store.offer == .purchase)
    }

    @Test func liveSubscriptionEndsTheProcessingMessageAfterAPurchase() async {
        var gateway = FakeStoreGateway()
        gateway.purchaseResult = .success(.verified(testTransaction()))
        let store = Self.makeStore(laterSources: [nil, "app_store"], gateway: gateway)
        await store.load()
        await store.purchase(testProduct)
        #expect(store.offer == .appStore)
        #expect(store.notice == nil)
    }

    @Test func liveSubscriptionEndsTheProcessingMessageAfterARestore() async {
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction())]
        let store = Self.makeStore(laterSources: ["app_store"], gateway: gateway)
        await store.load()
        await store.restore()
        #expect(store.offer == .appStore)
        #expect(store.notice == nil)
    }
}
