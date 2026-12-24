import CryptoKit
import Foundation

/// Why a purchase, a restore or a server call did not succeed.
enum SubscriptionFailure: Error, Equatable, Sendable {
    /// `409 other_source_active`: a web subscription is live.
    case otherSourceActive
    /// `409 workspace_mismatch`: the transaction is for another workspace.
    case workspaceMismatch
    /// `503 billing_unavailable`.
    case billingUnavailable
    case network
    /// An entitlement of this Apple ID belongs to another workspace.
    case otherWorkspace
    /// `409 subscription_in_other_workspace`: the server refuses a transaction that Apple
    /// accepted, because the subscription is live for another workspace.
    case paidElsewhere
    /// The transaction has no `appAccountToken`.
    case unlinked
    /// The state could not be read again before the purchase.
    case unconfirmed
    /// The state changed before the purchase.
    case stateChanged
    /// `403`: no `billing.manage` in the workspace of the purchase.
    case forbidden
    /// `401`.
    case signedOut
    /// `404` or `422`: the server does not accept this transaction.
    case refused
    /// The store could not verify the transaction.
    case unverified
    /// The App Store request failed.
    case store

    /// A new send cannot succeed. The user needs support.
    var isPermanent: Bool { self == .forbidden || self == .refused }

    /// The screen can say that the app sends the transaction again.
    var promisesResend: Bool { !isPermanent && self != .paidElsewhere }
}

/// The server operation that takes a transaction.
protocol SubscriptionServer: Sendable {
    /// Returns only when the server accepted the transaction. Throws `SubscriptionFailure`.
    func sync(workspaceID: String, signedTransaction: String, idempotencyKey: String) async throws
}

/// A server for a screen without a configured API.
struct UnconfiguredSubscriptionServer: SubscriptionServer {
    func sync(workspaceID _: String, signedTransaction _: String, idempotencyKey _: String) async throws {
        throw SubscriptionFailure.network
    }
}

/// The part of a problem body that names the reason of a conflict.
private struct ConflictProblem: Decodable {
    let errors: [ConflictIssue]?
}

private struct ConflictIssue: Decodable {
    let code: String?
}

/// `billing_apple_sync`.
struct LiveSubscriptionServer: SubscriptionServer {
    let client: Client

    func sync(workspaceID: String, signedTransaction: String, idempotencyKey: String) async throws {
        let capture = APIResponseCapture()
        let client = client
        let status: String
        do {
            let output = try await APIClient.capturing(capture) {
                try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                    try await client.billing_apple_sync(.init(body: .json(.init(
                        signed_transaction: signedTransaction,
                        workspace_id: workspaceID
                    ))))
                }
            }
            guard case .ok(let ok) = output else { throw SubscriptionFailure.network }
            status = try ok.body.json.status
        } catch {
            throw Self.failure(error, body: capture.errorBody)
        }
        guard status == "queued" || status == "duplicate" else { throw SubscriptionFailure.network }
    }

    /// The same key for the same signed transaction, also after a new start of the app.
    static func idempotencyKey(transactionID: String, signedTransaction: String) -> String {
        let digest = SHA256.hash(data: Data(signedTransaction.utf8))
        let hex = digest.prefix(16).map { String(format: "%02x", $0) }.joined()
        return "appstore-\(transactionID)-\(hex)"
    }

    static func failure(_ error: any Error, body: Data?) -> SubscriptionFailure {
        if let failure = error as? SubscriptionFailure { return failure }
        guard let apiError = APIError.unwrap(error) else { return .network }
        switch (apiError.status, apiError.code) {
        case (401, _): return .signedOut
        case (403, _): return .forbidden
        case (409, _): return conflict(body)
        case (503, .some("billing_unavailable")): return .billingUnavailable
        case (404, _), (422, _): return .refused
        default: return .network
        }
    }

    /// The reason of a `409` is the code of its field issue.
    private static func conflict(_ body: Data?) -> SubscriptionFailure {
        let problem = body.flatMap { try? JSONDecoder().decode(ConflictProblem.self, from: $0) }
        let codes = problem?.errors?.compactMap(\.code) ?? []
        if codes.contains("other_source_active") { return .otherSourceActive }
        if codes.contains("workspace_mismatch") { return .workspaceMismatch }
        if codes.contains("subscription_in_other_workspace") { return .paidElsewhere }
        // For example `idempotency_in_progress`: the first request still runs.
        return .network
    }
}
