import Foundation

/// Expected deliveries and goods receipts (E76, #2266), as `receiving.rs` answers them.
/// The service decodes them with `convertFromSnakeCase`. No response carries a price.
struct ExpectedLine: Decodable, Identifiable, Equatable, Sendable {
    let orderLineId: String
    let description: String
    let quantity: Double
    let receivedQuantity: Double
    let unit: String

    var id: String { orderLineId }
}

struct ExpectedOrder: Decodable, Identifiable, Equatable, Sendable {
    let orderId: String
    let orderNumber: String
    let supplierName: String
    let status: String
    var expectedDate: String?
    var confirmedDate: String?
    var lines: [ExpectedLine]

    var id: String { orderId }
}

struct GoodsReceiptLine: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let orderLineId: String
    let quantity: Double
    let reversedQuantity: Double
    var unit: String?
    let overTolerance: Bool

    /// True when a part of the line is not reversed yet.
    var canReverse: Bool { reversedQuantity < quantity }
}

struct GoodsReceipt: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let orderId: String
    let receivedAt: String
    var notes: String?
    var lines: [GoodsReceiptLine]
}

struct OrderNumbers: Equatable, Sendable {
    var byID: [String: String] = [:]
    /// The order list has more records, so some numbers can be missing.
    var hasMore = false
}

/// Why a receipt or a reversal cannot go to the server.
enum ReceiptIssue: Equatable, Sendable {
    case noQuantity
    case unreadableQuantity
    case reverseQuantity
    case reason
}

struct ReceiptInvalid: Error, Equatable {
    let issue: ReceiptIssue
}

/// The input of one order line.
struct ReceiptLineDraft: Identifiable, Equatable, Sendable {
    let line: ExpectedLine
    var quantity = ""
    var lotCode = ""
    var hasExpiry = false
    var expiresOn = Date()

    var id: String { line.orderLineId }
}

/// The input of one goods receipt. A line without a quantity is not received.
struct ReceiptDraft: Equatable, Sendable {
    var lines: [ReceiptLineDraft]
    /// Empty: the warehouse of the order.
    var warehouseID = ""
    var notes = ""

    init(order: ExpectedOrder) {
        lines = order.lines.map { ReceiptLineDraft(line: $0) }
    }

    func content(orderID: String, locale: Locale = .current) throws -> ReceiptContent {
        var booked: [ReceiptContent.Line] = []
        for draft in lines where draft.quantity.nonEmpty != nil {
            guard let quantity = DailyInput.positiveNumber(draft.quantity, locale: locale) else {
                throw ReceiptInvalid(issue: .unreadableQuantity)
            }
            booked.append(
                ReceiptContent.Line(
                    orderLineID: draft.line.orderLineId,
                    quantity: quantity,
                    lotCode: draft.lotCode.nonEmpty,
                    expiresOn: draft.hasExpiry ? PurchasingFormat.string(from: draft.expiresOn) : nil
                )
            )
        }
        guard !booked.isEmpty else { throw ReceiptInvalid(issue: .noQuantity) }
        return ReceiptContent(
            orderID: orderID, warehouseID: warehouseID.nonEmpty, notes: notes.nonEmpty, lines: booked
        )
    }
}

/// What a receipt sends, without its `client_receipt_id`. Equal content is the same receipt.
struct ReceiptContent: Encodable, Equatable, Sendable {
    struct Line: Encodable, Equatable, Sendable {
        let orderLineID: String
        let quantity: Double
        let lotCode: String?
        let expiresOn: String?
    }

    let orderID: String
    let warehouseID: String?
    let notes: String?
    let lines: [Line]
}

/// The input of a reversal.
struct ReversalDraft: Equatable, Sendable {
    var quantity = ""
    var reason = ""

    func values(locale: Locale = .current) throws -> (quantity: Double, reason: String) {
        guard let amount = DailyInput.positiveNumber(quantity, locale: locale) else {
            throw ReceiptInvalid(issue: .reverseQuantity)
        }
        guard let why = reason.nonEmpty else { throw ReceiptInvalid(issue: .reason) }
        return (amount, why)
    }
}
