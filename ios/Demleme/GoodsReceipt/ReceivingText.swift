import Foundation

/// Text of the expected delivery screens (`receiving.*` in the text catalog).
enum ReceivingText {
    static var title: String { UiText.text("receiving.title") }
    static var history: String { UiText.text("receiving.history") }
    static var empty: String { UiText.text("receiving.empty") }
    static var emptyReceipts: String { UiText.text("receiving.empty_receipts") }
    static var lines: String { UiText.text("receiving.lines") }
    static var ordered: String { UiText.text("receiving.ordered") }
    static var received: String { UiText.text("receiving.received") }
    static var receive: String { UiText.text("receiving.receive") }
    static var expectedDate: String { UiText.text("receiving.expected_date") }
    static var confirmedDate: String { UiText.text("receiving.confirmed_date") }
    static var warehouse: String { UiText.text("receiving.warehouse") }
    static var orderWarehouse: String { UiText.text("receiving.order_warehouse") }
    static var notes: String { UiText.text("receiving.notes") }
    static var quantity: String { UiText.text("receiving.quantity") }
    static var lotCode: String { UiText.text("receiving.lot_code") }
    static var hasExpiry: String { UiText.text("receiving.has_expiry") }
    static var expiresOn: String { UiText.text("receiving.expires_on") }
    static var confirm: String { UiText.text("receiving.confirm") }
    static var book: String { UiText.text("receiving.book") }
    static var cancel: String { UiText.text("common.cancel") }
    static var reverse: String { UiText.text("receiving.reverse") }
    static var reversed: String { UiText.text("receiving.reversed") }
    static var reason: String { UiText.text("receiving.reason") }
    static var overTolerance: String { UiText.text("receiving.over_tolerance") }
    static var unknownLine: String { UiText.text("receiving.unknown_line") }
    static var unknownOrder: String { UiText.text("receiving.unknown_order") }
    static var receiptRefused: String { UiText.text("receiving.receipt_refused") }
    static var stale: String { UiText.text("receiving.stale") }
    static var stillRunning: String { UiText.text("receiving.still_running") }
    static var reverseRefused: String { UiText.text("receiving.reverse_refused") }

    static func issue(_ issue: ReceiptIssue) -> String {
        switch issue {
        case .noQuantity: UiText.text("receiving.issue_empty")
        case .unreadableQuantity: UiText.text("receiving.issue_quantity")
        case .reverseQuantity: UiText.text("receiving.issue_reverse_quantity")
        case .reason: UiText.text("receiving.issue_reason")
        }
    }

    static func amount(_ value: Double, _ unit: String?) -> String {
        guard let unit else { return PurchasingFormat.number(value) }
        return "\(PurchasingFormat.number(value))\u{00A0}\(UiText.unitSymbol(unit))"
    }
}
