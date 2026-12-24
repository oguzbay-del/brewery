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

        #expect(delivery == .accepted(workspace: otherWorkspaceID, grantsAccess: true))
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
        #expect(second == [.accepted(workspace: subscriptionWorkspaceID, grantsAccess: true)])
        #expect(await counter.total == 1)

        let calls = await server.calls
        #expect(calls.count == 2)
        #expect(calls.first?.idempotencyKey == calls.last?.idempotencyKey)
    }

    @Test(arguments: [SubscriptionFailure.forbidden, .refused])
    func permanentFailureIsNotSentAgain(failure: SubscriptionFailure) async {
        let server = FakeSubscriptionServer(errors: [failure])
        let counter = FinishCounter()
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction(finished: counter))]
        let sync = SubscriptionSync(gateway: gateway, server: server)

        let first = await sync.sendUnfinished()
        let second = await sync.sendUnfinished()

        #expect(first == second)
        #expect(await server.calls.count == 1)
        #expect(await counter.total == 0)
    }

    @Test func newSessionSendsARefusedTransactionAgain() async {
        let server = FakeSubscriptionServer(errors: [.forbidden])
        let counter = FinishCounter()
        var gateway = FakeStoreGateway()
        gateway.waiting = [.verified(testTransaction(finished: counter))]
        let sync = SubscriptionSync(gateway: gateway, server: server)

        _ = await sync.sendUnfinished()
        await sync.sessionStarted()

        #expect(await server.calls.count == 2)
        #expect(await counter.total == 1)
    }

    @Test func requestOfThePreviousSessionChangesNothing() async {
        let server = HeldSubscriptionServer()
        let sync = SubscriptionSync(gateway: FakeStoreGateway(), server: server)
        let update = StoreUpdate.verified(testTransaction())

        let old = Task { await sync.deliver(update) }
        await server.waitForSends(1)
        await sync.sessionStarted()
        // The new user does not join the request of the old one.
        let new = Task { await sync.deliver(update) }
        await server.waitForSends(2)
        await server.answer(0, .forbidden)
        _ = await old.value
        await server.answer(1, .network)
        _ = await new.value

        // The late refusal of the old user does not stop the next send.
        let next = Task { await sync.deliver(update) }
        await server.waitForSends(3)
        await server.answer(2)
        let result = await next.value
        #expect(result == .accepted(workspace: subscriptionWorkspaceID, grantsAccess: true))
    }

    @Test func listenerResultsReachAnObserver() async {
        var gateway = FakeStoreGateway()
        gateway.arriving = [.verified(testTransaction())]
        let sync = SubscriptionSync(gateway: gateway, server: FakeSubscriptionServer())
        var results = await sync.listenerResults().makeAsyncIterator()

        await sync.start()

        let result = await results.next()
        #expect(result == .accepted(workspace: subscriptionWorkspaceID, grantsAccess: true))
    }

    @Test(arguments: [
        (HTTPResponse.Status.forbidden, SubscriptionFailure.forbidden),
        (.notFound, .refused),
        (HTTPResponse.Status(code: 422), .refused),
        (.internalServerError, .network),
    ])
    func liveServerSortsTheStatus(status: HTTPResponse.Status, expected: SubscriptionFailure) async {
        let transport = SubscriptionTransport(status: status, json: #"{"code":"x","status":\#(status.code)}"#)

        await #expect(throws: expected) {
            try await Self.server(transport).sync(workspaceID: "w1", signedTransaction: "a", idempotencyKey: "k")
        }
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
        ("subscription_in_other_workspace", SubscriptionFailure.paidElsewhere),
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
