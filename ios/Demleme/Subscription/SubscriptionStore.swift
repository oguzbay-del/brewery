import Foundation
import Observation

/// What the purchase part of the subscription screen shows. A user interface rule only:
/// the server checks the permission and the payment source.
enum SubscriptionOffer: Equatable, Sendable {
    /// The state or the workspace is not known.
    case hidden
    /// Business mode: no price and no purchase.
    case business
    /// A web subscription is live.
    case webSource
    /// An App Store subscription is live.
    case appStore
    /// No `billing.manage`.
    case noPermission
    /// A purchase waits for the server.
    case waiting
    /// No product id is configured, or the store has no such product.
    case unavailable
    case loadingProducts
    case productsFailed
    case purchase
}

/// A message after a purchase or a restore that is not an error.
enum SubscriptionNotice: Equatable, Sendable {
    /// The server accepted the transaction; its worker applies it later.
    case processing
    /// Ask to Buy.
    case pending
    case nothingToRestore
    /// The restored purchase belongs to another workspace.
    case otherWorkspace
}

/// State of the subscription screen on the iPhone and the iPad.
@MainActor
@Observable
final class SubscriptionStore {
    private(set) var products: [StoreProduct] = []
    private(set) var workspace: WorkspaceContext?
    private(set) var notice: SubscriptionNotice?
    private(set) var failure: SubscriptionFailure?
    /// `failure` came from a delivery of the open workspace, so the next send gives it again.
    private var failureIsFromDelivery = false
    /// A transaction of the open workspace that the server did not accept yet.
    private(set) var hasUndelivered = false
    private(set) var isBusy = false
    /// The number of loads that send unfinished transactions now. No purchase during that time.
    private var resending = 0

    private enum ProductsPhase { case loading, loaded, failed }
    private var productsPhase = ProductsPhase.loading
    private let summary: IPadE35SubscriptionStore

    @ObservationIgnored private let productIDs: [String]
    @ObservationIgnored private let gateway: any StoreGateway
    @ObservationIgnored private let sync: SubscriptionSync
    @ObservationIgnored private let loadWorkspace: @Sendable () async throws -> WorkspaceContext?
    @ObservationIgnored private let now: @Sendable () -> Date

    init(
        productIDs: [String],
        gateway: any StoreGateway,
        sync: SubscriptionSync,
        loadSummary: @escaping PhoneSubscriptionLoad,
        loadWorkspace: @escaping @Sendable () async throws -> WorkspaceContext?,
        now: @escaping @Sendable () -> Date = { Date() }
    ) {
        self.productIDs = productIDs
        self.gateway = gateway
        self.sync = sync
        self.loadWorkspace = loadWorkspace
        self.now = now
        summary = IPadE35SubscriptionStore(loader: loadSummary)
    }

    /// A store for a screen without a configured API.
    static func unconfigured() -> SubscriptionStore {
        let gateway = StoreKitGateway()
        return SubscriptionStore(
            productIDs: [],
            gateway: gateway,
            sync: SubscriptionSync(gateway: gateway, server: UnconfiguredSubscriptionServer()),
            loadSummary: PhoneSubscriptionLoader.unconfigured,
            loadWorkspace: { nil }
        )
    }

    var state: PhoneSubscriptionState { summary.state }

    var offer: SubscriptionOffer {
        guard case .loaded(let loaded) = state, let workspace else { return .hidden }
        if workspace.mode == "business" { return .business }
        guard workspace.mode == "home" else { return .hidden }
        switch liveSource(loaded) {
        case .some("web"): return .webSource
        case .some("app_store"): return .appStore
        case .some: return .hidden
        case .none: return purchaseOffer(workspace)
        }
    }

    var canManage: Bool { workspace?.permissions.contains("billing.manage") == true }

    var showsRestore: Bool {
        switch offer {
        case .purchase, .productsFailed, .waiting: true
        case .appStore: canManage
        default: false
        }
    }

    var showsRetry: Bool {
        guard let failure else { return hasUndelivered }
        return failure.promisesResend && failure != .unverified && failure != .unlinked
    }

    /// The store waits, or a manual refresh can send a refused transaction again.
    var showsRefresh: Bool { isAwaiting || failure?.isPermanent == true }

    /// The store waits for the server or for an approval.
    private var isAwaiting: Bool { notice == .processing || notice == .pending }

    private var openWorkspace: UUID? { workspace.flatMap { UUID(uuidString: $0.id) } }

    /// Reads the workspace, sends the unfinished transactions, then reads the state and products.
    func load() async {
        do {
            workspace = try await loadWorkspace()
        } catch {
            // The old workspace stays. A purchase reads it again.
        }
        resending += 1
        let deliveries = await sync.sendUnfinished()
        resending -= 1
        clearDeliveryFailure()
        hasUndelivered = false
        apply(deliveries, onlyActive: true)
        // A loaded state stays on screen, so the sheet of "manage subscription" stays open.
        if state == .failed {
            await summary.load()
        } else {
            await summary.refresh()
        }
        // The server shows the subscription now: the waiting message is old.
        if offer == .appStore { notice = nil }
        await loadProducts()
    }

    /// Loads again, for example when the app returns to the foreground.
    func reload() async {
        guard !isBusy else { return }
        await load()
    }

    /// The refresh button of the waiting state. It also ends the wait for an approval: the store
    /// sends no event when an approval is declined.
    func refresh() async {
        guard !isBusy else { return }
        if notice == .pending { notice = nil }
        await sync.clearRefusals()
        await reload()
    }

    /// Sends the waiting transactions again and reads the screen again.
    func retry() async {
        guard !isBusy else { return }
        isBusy = true
        defer { isBusy = false }
        failure = nil
        await sync.clearRefusals()
        await load()
    }

    /// Shows the results of the listener while the screen is open.
    func observeUpdates() async {
        for await delivery in await sync.listenerResults() {
            await received(delivery)
        }
    }

    func received(_ delivery: TransactionDelivery) async {
        switch delivery {
        case .accepted(let id, _) where id == openWorkspace:
            notice = nil
            clearDeliveryFailure()
            hasUndelivered = false
        case .failed(let id, _) where id == openWorkspace:
            notice = nil
        default:
            return
        }
        apply([delivery], onlyActive: true)
        await summary.refresh()
        if offer == .appStore { notice = nil }
    }

    func purchase(_ product: StoreProduct) async {
        guard !isBusy, offer == .purchase, let token = openWorkspace else { return }
        begin()
        defer { isBusy = false }
        guard await confirmPurchase(for: token) else { return }
        do {
            switch try await gateway.purchase(productID: product.id, appAccountToken: token) {
            case .cancelled:
                return
            case .pending:
                notice = .pending
            case .success(let update):
                showResult([await sync.deliver(update)], onlyActive: false)
                await refreshAfterDelivery()
            }
        } catch {
            failure = error as? SubscriptionFailure ?? .store
        }
    }

    func restore() async {
        guard !isBusy, showsRestore else { return }
        begin()
        defer { isBusy = false }
        do {
            var deliveries: [TransactionDelivery] = []
            for update in try await gateway.restore() {
                deliveries.append(await sync.deliver(update))
            }
            showResult(deliveries, onlyActive: true)
            if notice == nil, failure == nil { notice = .nothingToRestore }
            await refreshAfterDelivery()
        } catch is CancellationError {
            return
        } catch {
            failure = error as? SubscriptionFailure ?? .store
        }
    }

    private func begin() {
        isBusy = true
        notice = nil
        failure = nil
        failureIsFromDelivery = false
    }

    private func refreshAfterDelivery() async {
        await summary.refresh()
        if offer == .appStore, notice == .processing { notice = nil }
    }

    private func clearDeliveryFailure() {
        guard failureIsFromDelivery else { return }
        failure = nil
        failureIsFromDelivery = false
    }

    /// The screen can be old. Reads the workspace (without the cache) and the subscription again,
    /// and looks for a subscription of this Apple ID in another workspace.
    private func confirmPurchase(for token: UUID) async -> Bool {
        do {
            workspace = try await loadWorkspace()
        } catch {
            failure = .unconfirmed
            return false
        }
        await summary.refresh()
        guard case .loaded = state else {
            failure = .unconfirmed
            return false
        }
        guard openWorkspace == token, offer == .purchase else {
            failure = .stateChanged
            return false
        }
        for case .verified(let owned) in await gateway.currentEntitlements() {
            if let other = owned.appAccountToken, other != token {
                failure = .otherWorkspace
                return false
            }
        }
        return true
    }
}

/// The results of the deliveries and what the screen can offer.
extension SubscriptionStore {
    /// Shows the results of the open workspace. `onlyActive` leaves out the "being processed"
    /// message for an expired or revoked transaction.
    private func apply(_ deliveries: [TransactionDelivery], onlyActive: Bool) {
        guard let current = openWorkspace else { return }
        for delivery in deliveries {
            switch delivery {
            case .accepted(let id, let grantsAccess) where id == current:
                if grantsAccess || !onlyActive { notice = .processing }
            case .failed(let id, let reason) where id == current:
                failure = reason
                failureIsFromDelivery = true
                hasUndelivered = true
            default:
                break
            }
        }
    }

    /// The result of a purchase or a restore is always shown, also when the transaction
    /// belongs to another workspace.
    private func showResult(_ deliveries: [TransactionDelivery], onlyActive: Bool) {
        apply(deliveries, onlyActive: onlyActive)
        for delivery in deliveries where notice == nil && failure == nil {
            switch delivery {
            case .failed(let id, let reason) where id != openWorkspace:
                failure = reason == .paidElsewhere ? .paidElsewhere : .otherWorkspace
            case .accepted(let id, let grantsAccess) where id != openWorkspace:
                if grantsAccess || !onlyActive { notice = .otherWorkspace }
            case .noWorkspaceToken:
                failure = .unlinked
            case .unverified:
                failure = .unverified
            default:
                break
            }
        }
    }

    private func purchaseOffer(_ workspace: WorkspaceContext) -> SubscriptionOffer {
        guard workspace.permissions.contains("billing.manage") else { return .noPermission }
        if hasUndelivered || resending > 0 || isAwaiting { return .waiting }
        if productIDs.isEmpty { return .unavailable }
        switch productsPhase {
        case .loading: return .loadingProducts
        case .failed: return .productsFailed
        case .loaded: return products.isEmpty ? .unavailable : .purchase
        }
    }

    /// The source of the subscription that gives access now (same rule as the server).
    private func liveSource(_ loaded: PhoneSubscriptionSummary) -> String? {
        let time = now()
        return loaded.subscriptions.first { entry in
            ["active", "grace"].contains(entry.status) && entry.periodEndsAt.map { $0 > time } ?? true
        }?.source
    }

    /// Products are read only where the screen can offer them.
    private func loadProducts() async {
        guard !productIDs.isEmpty, workspace?.mode == "home", canManage else { return }
        productsPhase = .loading
        do {
            products = try await gateway.products(ids: productIDs)
            productsPhase = .loaded
        } catch {
            products = []
            productsPhase = .failed
        }
    }
}
