import Foundation

/// The renewal period of a product, as the store sends it.
struct StorePeriod: Equatable, Sendable {
    enum Unit: Equatable, Sendable {
        case day, week, month, year
    }

    let unit: Unit
    let count: Int
}

/// One auto-renewable product of the store. `displayPrice` is the only price the app shows.
struct StoreProduct: Identifiable, Equatable, Sendable {
    let id: String
    let displayName: String
    let displayPrice: String
    let period: StorePeriod?
}

/// A transaction that the store verified.
struct StoreTransaction: Sendable {
    let id: String
    /// The workspace of the purchase (`appAccountToken`).
    let appAccountToken: UUID?
    /// The signed transaction (JWS). The server verifies it again.
    let signedTransaction: String
    /// End of the paid period.
    var expiresAt: Date?
    /// Refunded or revoked by the store.
    var isRevoked = false
    /// Marks the transaction as done. Call it only after the server accepted the transaction.
    let finish: @Sendable () async -> Void

    func grantsAccess(at time: Date) -> Bool {
        !isRevoked && expiresAt.map { $0 > time } ?? true
    }
}

/// One transaction of the store with the result of its verification.
enum StoreUpdate: Sendable {
    case verified(StoreTransaction)
    case unverified
}

/// The result of one purchase request.
enum StorePurchaseResult: Sendable {
    case success(StoreUpdate)
    /// The purchase waits for an approval (Ask to Buy).
    case pending
    case cancelled
}

/// The part of the App Store that the app uses. `StoreKitGateway` is the live one; tests use a fake.
protocol StoreGateway: Sendable {
    /// The auto-renewable products with these ids, in the order of `ids`.
    func products(ids: [String]) async throws -> [StoreProduct]
    func purchase(productID: String, appAccountToken: UUID) async throws -> StorePurchaseResult
    /// Synchronizes with the App Store, then returns the current entitlements.
    func restore() async throws -> [StoreUpdate]
    /// The entitlements that the device knows now, without a sync with the App Store.
    func currentEntitlements() async -> [StoreUpdate]
    /// The transactions that are not finished.
    func unfinished() async -> [StoreUpdate]
    /// The transactions that arrive outside a purchase request.
    func updates() -> AsyncStream<StoreUpdate>
}

/// The product ids of the subscription, from `Info.plist`. Empty means that purchase is off.
enum SubscriptionConfiguration {
    static let productIDsKey = "GRISTORA_SUBSCRIPTION_PRODUCT_IDS"

    /// The ids of the value, separated by commas or spaces.
    static func productIDs(infoDictionary: [String: Any]? = Bundle.main.infoDictionary) -> [String] {
        guard let raw = infoDictionary?[productIDsKey] as? String, !raw.contains("$(") else { return [] }
        return raw.split { $0 == "," || $0.isWhitespace }.map(String.init)
    }
}
