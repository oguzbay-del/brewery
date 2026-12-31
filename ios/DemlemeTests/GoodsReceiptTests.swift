@testable import Demleme
import Foundation
import Testing

private let receipt = """
{"id":"r-1","order_id":"o-1","client_receipt_id":"c-1","warehouse_id":null,\
"received_at":"2026-12-24T09:00:00Z","notes":null,"lines":[{"id":"rl-1","order_line_id":"ol-1",\
"quantity":6,"reversed_quantity":0,"unit":"bag","lot_id":null,"over_tolerance":false}]}
"""

private let lost = QueuedTransport.Reply(
    status: 500,
    body: #"{"code":"internal","status":500,"title":"Error","request_id":"req-1"}"#
)

private func order() -> ExpectedOrder {
    ExpectedOrder(
        orderId: "o-1", orderNumber: "SA-2027-00001", supplierName: "Malt", status: "sent",
        lines: [ExpectedLine(
            orderLineId: "ol-1", description: "Pale malt", quantity: 10, receivedQuantity: 0, unit: "bag"
        )]
    )
}

/// The writes without the session request.
private func writes(_ transport: QueuedTransport) async -> [QueuedTransport.Request] {
    await transport.requests.filter { $0.method == "POST" }
}

@MainActor
struct ReceiptFormStoreTests {
    private let english = Locale(identifier: "en_US")

    @Test func aRetryKeepsBothKeysAndAChangedReceiptGetsNewOnes() async throws {
        let created = QueuedTransport.Reply(status: 201, body: receipt)
        let transport = QueuedTransport([QueuedTransport.session(mode: "business"), lost, created, created])
        let service = LiveGoodsReceiptService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
        let store = ReceiptFormStore(service: service, order: order(), locale: english)
        store.draft.lines[0].quantity = "6"
        let first = await store.submit()
        #expect(!first)
        // The answer has the shape of a goods receipt, not the one that the contract names.
        let second = await store.submit()
        #expect(second)
        store.draft.lines[0].quantity = "4"
        let third = await store.submit()
        #expect(third)

        let sent = await writes(transport)
        try #require(sent.count == 3)
        let ids = try sent.map { try $0.json()["client_receipt_id"] as? String }
        #expect(ids[0] == ids[1])
        #expect(ids[1] != ids[2])
        #expect(sent[0].idempotencyKey == sent[1].idempotencyKey)
        #expect(sent[1].idempotencyKey != sent[2].idempotencyKey)
    }

    @Test func aReopenedFormKeepsTheReceiptIDUntilASuccess() async throws {
        let created = QueuedTransport.Reply(status: 201, body: receipt)
        let transport = QueuedTransport([QueuedTransport.session(mode: "business"), lost, created, created])
        let service = LiveGoodsReceiptService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
        // Each call is a new form. The third one follows a success, so it is a new delivery.
        for _ in 0..<3 {
            let store = ReceiptFormStore(service: service, order: order(), locale: english)
            store.draft.lines[0].quantity = "6"
            _ = await store.submit()
        }

        let sent = await writes(transport)
        try #require(sent.count == 3)
        let ids = try sent.map { try $0.json()["client_receipt_id"] as? String }
        #expect(ids[0] == ids[1])
        #expect(ids[1] != ids[2])
        #expect(sent[0].idempotencyKey == sent[1].idempotencyKey)
    }

    @Test func aReopenedReversalKeepsItsKeyUntilASuccess() async throws {
        let done = QueuedTransport.Reply(body: receipt)
        let transport = QueuedTransport([QueuedTransport.session(mode: "business"), lost, done, done])
        let service = LiveGoodsReceiptService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
        // Each call is a new form. The third one follows a success, so it is a new reversal.
        for _ in 0..<3 {
            let store = ReversalFormStore(service: service, receiptID: "r-1", lineID: "rl-1", locale: english)
            store.draft = ReversalDraft(quantity: "1", reason: "damaged")
            _ = await store.submit()
        }

        let sent = await writes(transport)
        try #require(sent.count == 3)
        #expect(sent[0].idempotencyKey != nil)
        #expect(sent[0].idempotencyKey == sent[1].idempotencyKey)
        #expect(sent[1].idempotencyKey != sent[2].idempotencyKey)
    }

    @Test func aRequestThatStillRunsIsNotARefusal() async {
        let running = QueuedTransport.Reply(
            status: 409,
            body: #"{"code":"idempotency_in_progress","status":409,"title":"Busy","request_id":"req-1"}"#
        )
        let transport = QueuedTransport([QueuedTransport.session(mode: "business"), running])
        let service = LiveGoodsReceiptService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
        let store = ReceiptFormStore(service: service, order: order(), locale: english)
        store.draft.lines[0].quantity = "6"
        let sent = await store.submit()
        #expect(!sent)
        #expect(store.notice == ReceivingText.stillRunning)
    }

    @Test func aFailedSecondReadMarksTheRecordStale() async {
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"), .init(body: "[]"), .init(body: "[\(receipt)]"),
        ])
        let service = LiveGoodsReceiptService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        let store = DeliveryOrderStore(service: service, orderID: "o-1")
        await store.load()
        #expect(!store.isStale)
        // The queue is empty now, so the next read fails.
        await store.load()
        #expect(store.isStale)
        guard case let .loaded(record) = store.phase else {
            Issue.record("the old record is gone")
            return
        }
        #expect(record.receipts.map(\.id) == ["r-1"])
    }

    @Test func theReceiptHistoryKeepsTheMoreRecordsMarkOfTheOrders() async throws {
        let page = QueuedTransport.Reply(body: #"{"items":[],"next_cursor":"next"}"#)
        let pages = Array(repeating: page, count: PurchasingList<PurchasingOrder>.maxPages)
        let transport = QueuedTransport(
            [QueuedTransport.session(mode: "business"), .init(body: "[\(receipt)]")] + pages
        )
        let service = LiveGoodsReceiptService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        let store = ReceiptHistoryStore(service: service)
        await store.load()
        guard case let .loaded(history) = store.phase else {
            Issue.record("not loaded")
            return
        }
        #expect(history.orderNumbers.hasMore)
    }

    @Test func aReceiptNeedsAReadableQuantity() {
        var draft = ReceiptDraft(order: order())
        #expect(throws: ReceiptInvalid(issue: .noQuantity)) {
            try draft.content(orderID: "o-1", locale: english)
        }
        draft.lines[0].quantity = "x"
        #expect(throws: ReceiptInvalid(issue: .unreadableQuantity)) {
            try draft.content(orderID: "o-1", locale: english)
        }
    }

    @Test func aReversalNeedsAQuantityAndAReason() {
        #expect(throws: ReceiptInvalid(issue: .reverseQuantity)) {
            try ReversalDraft(quantity: "", reason: "wrong").values(locale: english)
        }
        #expect(throws: ReceiptInvalid(issue: .reason)) {
            try ReversalDraft(quantity: "1", reason: " ").values(locale: english)
        }
    }

    @Test func theReceiptListReadsTheServerShape() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"), .init(body: "[\(receipt)]"),
        ])
        let service = LiveGoodsReceiptService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        let receipts = try await service.receipts(orderID: "o-1")
        #expect(receipts.map(\.id) == ["r-1"])
        #expect(receipts.first?.lines.first?.canReverse == true)
    }

    @Test func aRefusedReadStaysAnError() async {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(403)])
        let service = LiveGoodsReceiptService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        await #expect(throws: (any Error).self) {
            _ = try await service.receipts(orderID: nil)
        }
    }
}
