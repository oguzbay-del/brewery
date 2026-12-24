import Foundation
import StoreKit

/// `StoreGateway` with StoreKit 2.
struct StoreKitGateway: StoreGateway {
    func products(ids: [String]) async throws -> [StoreProduct] {
        do {
            let found = try await Product.products(for: ids)
            return ids.compactMap { id in
                found.first { $0.id == id && $0.type == .autoRenewable }.map(Self.product)
            }
        } catch {
            throw Self.failure(error)
        }
    }

    func purchase(productID: String, appAccountToken: UUID) async throws -> StorePurchaseResult {
        do {
            guard let product = try await Product.products(for: [productID]).first else {
                throw SubscriptionFailure.store
            }
            let result = try await product.purchase(options: [.appAccountToken(appAccountToken)])
            switch result {
            case .success(let verification):
                return .success(Self.update(verification))
            case .pending:
                return .pending
            case .userCancelled:
                return .cancelled
            @unknown default:
                throw SubscriptionFailure.store
            }
        } catch StoreKitError.userCancelled {
            return .cancelled
        } catch {
            throw Self.failure(error)
        }
    }

    func restore() async throws -> [StoreUpdate] {
        do {
            try await AppStore.sync()
        } catch StoreKitError.userCancelled {
            throw CancellationError()
        } catch {
            throw Self.failure(error)
        }
        return await currentEntitlements()
    }

    func currentEntitlements() async -> [StoreUpdate] {
        var found: [StoreUpdate] = []
        for await result in StoreKit.Transaction.currentEntitlements {
            found.append(Self.update(result))
        }
        return found
    }

    func unfinished() async -> [StoreUpdate] {
        var found: [StoreUpdate] = []
        for await result in StoreKit.Transaction.unfinished {
            found.append(Self.update(result))
        }
        return found
    }

    func updates() -> AsyncStream<StoreUpdate> {
        AsyncStream { continuation in
            let task = Task {
                for await result in StoreKit.Transaction.updates {
                    continuation.yield(Self.update(result))
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    private static func update(_ result: VerificationResult<StoreKit.Transaction>) -> StoreUpdate {
        guard case .verified(let transaction) = result else { return .unverified }
        return .verified(StoreTransaction(
            id: String(transaction.id),
            appAccountToken: transaction.appAccountToken,
            signedTransaction: result.jwsRepresentation,
            expiresAt: transaction.expirationDate,
            isRevoked: transaction.revocationDate != nil,
            finish: { await transaction.finish() }
        ))
    }

    private static func product(_ product: Product) -> StoreProduct {
        StoreProduct(
            id: product.id,
            displayName: product.displayName,
            displayPrice: product.displayPrice,
            period: (product.subscription?.subscriptionPeriod).flatMap(Self.period)
        )
    }

    private static func period(_ period: Product.SubscriptionPeriod) -> StorePeriod? {
        let unit: StorePeriod.Unit
        switch period.unit {
        case .day: unit = .day
        case .week: unit = .week
        case .month: unit = .month
        case .year: unit = .year
        @unknown default: return nil
        }
        return StorePeriod(unit: unit, count: period.value)
    }

    private static func failure(_ error: any Error) -> SubscriptionFailure {
        if let failure = error as? SubscriptionFailure { return failure }
        if let storeError = error as? StoreKitError, case .networkError = storeError { return .network }
        if error is URLError { return .network }
        return .store
    }
}
