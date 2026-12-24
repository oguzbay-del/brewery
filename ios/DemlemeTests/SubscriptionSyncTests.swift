@testable import Demleme
import Foundation
import HTTPTypes
import Testing

@Suite("Subscription sync")
struct SubscriptionSyncTests {
    @Test func transactionGoesToTheWorkspaceOfItsToken() async {
        let server = FakeSubscriptionServer()
        let sync = SubscriptionSync(gateway: FakeStoreGateway(), server: server)

        let delivery = await sync.deliver(.verified(testTransaction(token: otherWorkspaceID)))

        #expect(delivery == .accepted(workspace: otherWorkspaceID))
        let calls = await server.calls
        #expect(calls.map(\.workspaceID) == [otherWorkspaceID.uuidString.lowercased()])
        #expect(calls.first?.signedTransaction == "header.payload.signature")
    }

    @Test func transactionWithoutTokenIsNotSent() async {
        let server = FakeSubscriptionServer()
        let counter = FinishCounter()
        let sync = SubscriptionSync(gateway: FakeStoreGateway(), server: server)

        let delivery = await sync.deliver(.verified(testTransaction(token: nil, finished: counter)))

        #expect(delivery == .noWorkspaceToken)
        #expect(await server.calls.isEmpty)
        #expect(await counter.total == 0)
    }

    @Test func unverifiedTransactionIsRefused() async {
        let server = FakeSubscriptionServer()
        let sync = SubscriptionSync(gateway: FakeStoreGateway(), server: server)

        #expect(await sync.deliver(.unverified) == .unverified)
        #expect(await server.calls.isEmpty)
    }

    @Test func finishOnlyAfterTheServerAcceptedAndRetryWithTheSameKey() async {
        let server = FakeSubscriptionServer(errors: [.network])
        let counter = FinishCounter()
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction(finished: counter))]
        let sync = SubscriptionSync(gateway: gateway, server: server)

        let first = await sync.sendUnfinished()
        #expect(first == [.failed(workspace: subscriptionWorkspaceID, .network)])
        #expect(await counter.total == 0)

        let second = await sync.sendUnfinished()
        #expect(second == [.accepted(workspace: subscriptionWorkspaceID)])
        #expect(await counter.total == 1)

        let calls = await server.calls
        #expect(calls.count == 2)
        #expect(calls.first?.idempotencyKey == calls.last?.idempotencyKey)
    }

    @Test func liveServerSendsTheBodyAndTheIdempotencyKey() async throws {
        let transport = SubscriptionTransport(status: .ok, json: #"{"status":"duplicate"}"#)

        try await Self.server(transport).sync(workspaceID: "w1", signedTransaction: "a.b.c", idempotencyKey: "key-1")

        let request = try #require(await transport.request)
        #expect(request.path == "/v1/billing/apple/sync")
        #expect(request.headerFields[HTTPField.Name("Idempotency-Key")!] == "key-1")
        let data = Data(await transport.body.utf8)
        let body = try #require(JSONSerialization.jsonObject(with: data) as? [String: String])
        #expect(body == ["workspace_id": "w1", "signed_transaction": "a.b.c"])
    }

    @Test(arguments: [
        ("other_source_active", SubscriptionFailure.otherSourceActive),
        ("workspace_mismatch", SubscriptionFailure.workspaceMismatch),
    ])
    func liveServerReadsTheReasonOfAConflict(code: String, expected: SubscriptionFailure) async {
        let json = #"{"code":"conflict","status":409,"errors":[{"field":"/","code":"\#(code)"}]}"#
        let transport = SubscriptionTransport(status: .conflict, json: json)

        await #expect(throws: expected) {
            try await Self.server(transport).sync(workspaceID: "w1", signedTransaction: "a", idempotencyKey: "k")
        }
    }

    @Test func liveServerReportsBillingUnavailable() async {
        let json = #"{"code":"billing_unavailable","status":503}"#
        let transport = SubscriptionTransport(status: .serviceUnavailable, json: json)

        await #expect(throws: SubscriptionFailure.billingUnavailable) {
            try await Self.server(transport).sync(workspaceID: "w1", signedTransaction: "a", idempotencyKey: "k")
        }
    }

    @Test func productIDsComeFromTheConfiguration() {
        let key = SubscriptionConfiguration.productIDsKey
        #expect(SubscriptionConfiguration.productIDs(infoDictionary: [:]).isEmpty)
        #expect(SubscriptionConfiguration.productIDs(infoDictionary: [key: ""]).isEmpty)
        #expect(SubscriptionConfiguration.productIDs(infoDictionary: [key: "a, b"]) == ["a", "b"])
    }

    private static func server(_ transport: SubscriptionTransport) -> LiveSubscriptionServer {
        let api = APIClient(serverURL: URL(string: "https://api.test")!, transport: transport)
        return LiveSubscriptionServer(client: api.client)
    }
}
