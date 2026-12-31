import Foundation
import OpenAPIRuntime

/// The goods receipt operations of the server that the iOS screens use.
protocol GoodsReceiptService: Sendable {
    func openOrders() async throws -> [ExpectedOrder]
    /// The newest receipts; `orderID` limits them to one order.
    func receipts(orderID: String?) async throws -> [GoodsReceipt]
    func order(id: String) async throws -> PurchasingOrder
    /// Order numbers by order id. Empty when they cannot be read.
    func orderNumbers() async -> OrderNumbers
    /// Empty when the role cannot read the warehouses.
    func warehouses() async -> PurchasingList<PurchasingWarehouse>
    /// The same content keeps its `client_receipt_id` until a success or a final refusal.
    func receive(_ content: ReceiptContent) async throws
    func reverse(receiptID: String, lineID: String, quantity: Double, reason: String) async throws
}

/// The live service. It uses the workspace, decoding and retry helpers of Purchasing.
struct LiveGoodsReceiptService: GoodsReceiptService {
    private let base: LivePurchasingService

    init(api: APIClient, workspace: WorkspaceResolver, retryKeys: RetryKeys = .shared) {
        base = LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    /// Runs a receipt operation and keeps its raw answer. The contract gives the name `Receipt`
    /// also to the body of `stock_receive`, so the generated client cannot read a goods receipt.
    /// A read error after a success answer is therefore not a failure.
    private static func readingRaw(
        _ capture: APIResponseCapture,
        call: @Sendable () async throws -> Void
    ) async throws {
        do {
            try await APIClient.capturing(capture, operation: call)
        } catch is ClientError where capture.data != nil {
            // The answer is in `capture`. An error answer of the server does not fill it.
        }
    }

    func openOrders() async throws -> [ExpectedOrder] {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await APIClient.capturing(capture) {
            let output = try await api.client.openorder_list(.init(path: .init(workspace_id: id)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode([ExpectedOrder].self, from: capture)
    }

    func receipts(orderID: String?) async throws -> [GoodsReceipt] {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await Self.readingRaw(capture) {
            let output = try await api.client.goodsreceipt_list(
                .init(path: .init(workspace_id: id), query: .init(order_id: orderID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode([GoodsReceipt].self, from: capture)
    }

    func order(id: String) async throws -> PurchasingOrder {
        try await base.order(id: id)
    }

    func orderNumbers() async -> OrderNumbers {
        let orders = (try? await base.orders(status: nil)) ?? PurchasingList()
        return OrderNumbers(
            byID: Dictionary(
                orders.items.map { ($0.id, $0.orderNumber) }, uniquingKeysWith: { first, _ in first }
            ),
            hasMore: orders.hasMore
        )
    }

    func warehouses() async -> PurchasingList<PurchasingWarehouse> {
        (try? await base.warehouses()) ?? PurchasingList()
    }

    /// `RetryKeys` keeps the `client_receipt_id` of each content outside the form, so a form that
    /// is closed and opened again cannot book the same goods twice.
    func receive(_ content: ReceiptContent) async throws {
        let id = try await base.workspaceID()
        let receipt = try RetryKeys.Signature(
            operation: "goodsreceipt_client_id", workspaceID: id, body: content
        )
        try await base.retryKeys.send(receipt) { clientReceiptID in
            try await send(content, clientReceiptID: clientReceiptID, workspaceID: id)
        }
    }

    /// The idempotency key belongs to the whole body, with `client_receipt_id`.
    private func send(_ content: ReceiptContent, clientReceiptID: String, workspaceID id: String) async throws {
        let lines = content.lines.map { line in
            Components.Schemas.NewReceiptLine(
                expires_on: line.expiresOn,
                lot_code: line.lotCode,
                order_line_id: line.orderLineID,
                quantity: line.quantity
            )
        }
        let body = Components.Schemas.NewReceipt(
            client_receipt_id: clientReceiptID,
            lines: lines,
            notes: content.notes,
            order_id: content.orderID,
            warehouse_id: content.warehouseID
        )
        let signature = try RetryKeys.Signature(operation: "goodsreceipt_create", workspaceID: id, body: body)
        let api = base.api
        try await base.retryKeys.send(signature) { key in
            try await Self.readingRaw(APIResponseCapture()) {
                try await APIClient.withHeaders(idempotencyKey: key) {
                    let output = try await api.client.goodsreceipt_create(
                        .init(path: .init(workspace_id: id), body: .json(body))
                    )
                    // 201: booked now. 200: this `client_receipt_id` was booked before.
                    switch output {
                    case .ok, .created: return
                    default: throw APIError.unexpected(status: 0)
                    }
                }
            }
        }
    }

    func reverse(receiptID: String, lineID: String, quantity: Double, reason: String) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.NewReversal(quantity: quantity, reason: reason, receipt_line_id: lineID)
        let signature = try RetryKeys.Signature(
            operation: "goodsreceipt_reverse", workspaceID: id, ids: ["id": receiptID], body: body
        )
        let api = base.api
        try await base.retryKeys.send(signature) { key in
            try await Self.readingRaw(APIResponseCapture()) {
                try await APIClient.withHeaders(idempotencyKey: key) {
                    let output = try await api.client.goodsreceipt_reverse(
                        .init(path: .init(workspace_id: id, id: receiptID), body: .json(body))
                    )
                    guard case .ok = output else { throw APIError.unexpected(status: 0) }
                }
            }
        }
    }
}
