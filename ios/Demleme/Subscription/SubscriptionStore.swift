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
    /// A transaction of the open workspace that the server did not accept yet.
    private(set) var hasUndelivered = false
    private(set) var isBusy = false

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

    var showsRetry: Bool { hasUndelivered || (failure != nil && failure != .unverified) }

    /// Reads the workspace, sends the unfinished transactions, then reads the state and products.
    func load() async {
        workspace = try? await loadWorkspace()
        failure = nil
        hasUndelivered = false
        apply(await sync.sendUnfinished())
        await summary.load()
        // The server shows the subscription now: the "being processed" message is old.
        if offer == .appStore { notice = nil }
        await loadProducts()
    }

    /// Sends the waiting transactions again and reads the screen again.
    func retry() async {
        guard !isBusy else { return }
        isBusy = true
        defer { isBusy = false }
        await load()
    }

    func purchase(_ product: StoreProduct) async {
        guard !isBusy, offer == .purchase, let token = workspace.flatMap({ UUID(uuidString: $0.id) })
        else { return }
        begin()
        defer { isBusy = false }
        do {
            switch try await gateway.purchase(productID: product.id, appAccountToken: token) {
            case .cancelled:
                return
            case .pending:
                notice = .pending
            case .success(let update):
                let delivery = await sync.deliver(update)
                if delivery == .unverified || delivery == .noWorkspaceToken {
                    failure = .unverified
                }
                apply([delivery])
                if notice == .processing { await summary.load() }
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
            apply(deliveries)
            if notice == nil, failure == nil { notice = restoreNotice(deliveries) }
            await summary.load()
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
    }

    /// Shows the results of the open workspace only.
    private func apply(_ deliveries: [TransactionDelivery]) {
        guard let current = workspace.flatMap({ UUID(uuidString: $0.id) }) else { return }
        for delivery in deliveries {
            switch delivery {
            case .accepted(let id) where id == current:
                notice = .processing
            case .failed(let id, let reason) where id == current:
                failure = reason
                hasUndelivered = true
            default:
                break
            }
        }
    }

    private func restoreNotice(_ deliveries: [TransactionDelivery]) -> SubscriptionNotice {
        let accepted = deliveries.contains {
            if case .accepted = $0 { return true }
            return false
        }
        return accepted ? .otherWorkspace : .nothingToRestore
    }

    private func purchaseOffer(_ workspace: WorkspaceContext) -> SubscriptionOffer {
        guard workspace.permissions.contains("billing.manage") else { return .noPermission }
        if hasUndelivered || notice == .processing { return .waiting }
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
