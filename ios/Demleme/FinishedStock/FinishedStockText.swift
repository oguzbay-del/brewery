import Foundation

/// Text of the finished goods screens (`finished_stock.*` in the text catalog).
enum FinishedStockText {
    static var title: String { UiText.text("finished_stock.title") }
    static var stock: String { UiText.text("finished_stock.stock") }
    static var lots: String { UiText.text("finished_stock.lots") }
    static var view: String { UiText.text("finished_stock.view") }
    static var statusAll: String { UiText.text("finished_stock.status_all") }
    static var emptyStock: String { UiText.text("finished_stock.empty_stock") }
    static var emptyLots: String { UiText.text("finished_stock.empty_lots") }
    static var noWarehouse: String { UiText.text("finished_stock.no_warehouse") }
    static var product: String { UiText.text("finished_stock.product") }
    static var noProduct: String { UiText.text("finished_stock.no_product") }
    static var statusLabel: String { UiText.text("finished_stock.status") }
    static var lotCode: String { UiText.text("finished_stock.lot_code") }
    static var quantity: String { UiText.text("finished_stock.quantity") }
    static var packagedAt: String { UiText.text("finished_stock.packaged_at") }
    static var expiresOn: String { UiText.text("finished_stock.expires_on") }
    static var warehouse: String { UiText.text("finished_stock.warehouse") }
    static var notes: String { UiText.text("finished_stock.notes") }
    static var movements: String { UiText.text("finished_stock.movements") }
    static var containers: String { UiText.text("finished_stock.containers") }
    static var reason: String { UiText.text("finished_stock.reason") }
    static var adjust: String { UiText.text("finished_stock.adjust") }
    static var adjustQuantity: String { UiText.text("finished_stock.adjust_quantity") }
    static var adjustHint: String { UiText.text("finished_stock.adjust_hint") }
    static var issueQuantity: String { UiText.text("finished_stock.issue_quantity") }
    static var releaseRefused: String { UiText.text("finished_stock.release_refused") }
    static var adjustRefused: String { UiText.text("finished_stock.adjust_refused") }

    static var create: String { UiText.text("finished_stock.create") }
    static var edit: String { UiText.text("finished_stock.edit") }
    static var packagingLine: String { UiText.text("finished_stock.packaging_line") }
    static var createHint: String { UiText.text("finished_stock.create_hint") }
    static var hasExpiry: String { UiText.text("finished_stock.has_expiry") }
    static var createRefused: String { UiText.text("finished_stock.create_refused") }
    static var editRefused: String { UiText.text("finished_stock.edit_refused") }
    static var scanBarcode: String { UiText.text("finished_stock.scan_barcode") }
    static var barcodeNoProduct: String { UiText.text("finished_stock.barcode_no_product") }
    static var showAllProducts: String { UiText.text("finished_stock.show_all_products") }
    static var choose: String { UiText.text("trade.choose") }

    static func status(_ code: String) -> String {
        switch code {
        case "quarantine": UiText.text("finished_stock.status_quarantine")
        case "sellable": UiText.text("finished_stock.status_sellable")
        case "blocked": UiText.text("finished_stock.status_blocked")
        case "destroyed": UiText.text("finished_stock.status_destroyed")
        default: code
        }
    }

    static func step(_ status: String) -> String {
        switch status {
        case "sellable": UiText.text("finished_stock.step_sellable")
        case "blocked": UiText.text("finished_stock.step_blocked")
        case "destroyed": UiText.text("finished_stock.step_destroyed")
        default: status
        }
    }

    static func movement(_ kind: String) -> String {
        switch kind {
        case "produce": UiText.text("finished_stock.move_produce")
        case "ship": UiText.text("finished_stock.move_ship")
        case "return": UiText.text("finished_stock.move_return")
        case "adjust": UiText.text("finished_stock.move_adjust")
        case "count": UiText.text("finished_stock.move_count")
        case "destroy": UiText.text("finished_stock.move_destroy")
        default: kind
        }
    }

    /// The three quantities of one stock row.
    static func totals(_ row: FinishedStockRow) -> String {
        [
            "\(status("sellable")): \(row.sellable)",
            "\(status("quarantine")): \(row.quarantine)",
            "\(status("blocked")): \(row.blocked)",
        ].joined(separator: " · ")
    }

    /// A server time for display; an unreadable value shows as it is.
    static func time(_ text: String) -> String {
        (try? RFC3339DateTranscoder().decode(text))?.formatted(date: .abbreviated, time: .shortened) ?? text
    }
}
