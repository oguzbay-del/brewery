@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime

let subscriptionWorkspaceID = UUID(uuidString: "0192f1c0-7a3b-7000-8000-000000000001")!
let otherWorkspaceID = UUID(uuidString: "0192f1c0-7a3b-7000-8000-000000000002")!
let testProduct = StoreProduct(
    id: "test.product",
    displayName: "Test",
    displayPrice: "$1.00",
    period: StorePeriod(unit: .month, count: 1)
)

/// Counts how often a transaction was finished.
actor FinishCounter {
    private(set) var total = 0

    func finish() {
        total += 1
    }
}

func testTransaction(
    token: UUID? = subscriptionWorkspaceID,
    finished: FinishCounter = FinishCounter()
) -> StoreTransaction {
    StoreTransaction(
        id: "1000",
        appAccountToken: token,
        signedTransaction: "header.payload.signature",
        finish: { await finished.finish() }
    )
}

/// A store with fixed answers.
struct FakeStoreGateway: StoreGateway {
    var found: [StoreProduct] = [testProduct]
    var purchaseResult = StorePurchaseResult.cancelled
    var waiting: [StoreUpdate] = []

    func products(ids _: [String]) async throws -> [StoreProduct] {
        found
    }

    func purchase(productID _: String, appAccountToken _: UUID) async throws -> StorePurchaseResult {
        purchaseResult
    }

    func restore() async throws -> [StoreUpdate] {
        waiting
    }

    func unfinished() async -> [StoreUpdate] {
        waiting
    }

    func updates() -> AsyncStream<StoreUpdate> {
        AsyncStream { $0.finish() }
    }
}

/// Records the calls. It throws the next error of `errors` until the list is empty.
actor FakeSubscriptionServer: SubscriptionServer {
    struct Call: Sendable, Equatable {
        let workspaceID: String
        let signedTransaction: String
        let idempotencyKey: String
    }

    private(set) var calls: [Call] = []
    private var errors: [SubscriptionFailure]

    init(errors: [SubscriptionFailure] = []) {
        self.errors = errors
    }

    func sync(workspaceID: String, signedTransaction: String, idempotencyKey: String) async throws {
        calls.append(Call(
            workspaceID: workspaceID,
            signedTransaction: signedTransaction,
            idempotencyKey: idempotencyKey
        ))
        if !errors.isEmpty { throw errors.removeFirst() }
    }
}

/// A transport with one fixed answer. It keeps the request and its body.
actor SubscriptionTransport: ClientTransport {
    private(set) var request: HTTPRequest?
    private(set) var body = ""
    private let status: HTTPResponse.Status
    private let json: String

    init(status: HTTPResponse.Status, json: String) {
        self.status = status
        self.json = json
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        self.request = request
        if let body {
            self.body = try await String(collecting: body, upTo: 100_000)
        }
        let type = status.code < 400 ? "application/json" : "application/problem+json"
        let response = HTTPResponse(status: status, headerFields: [.contentType: type])
        return (response, HTTPBody(json))
    }
}
