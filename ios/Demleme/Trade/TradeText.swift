import Foundation

/// Text of the trade screens (`trade.*` in the text catalog).
enum TradeText {
    static var title: String { UiText.text("trade.title") }
    static var items: String { UiText.text("trade.items") }
    static var warehouses: String { UiText.text("trade.warehouses") }
    static var products: String { UiText.text("trade.products") }
    static var search: String { UiText.text("trade.search") }
    static var activeOnly: String { UiText.text("trade.active_only") }
    static var empty: String { UiText.text("trade.empty") }
    static var more: String { UiText.text("trade.more") }
    static var add: String { UiText.text("trade.add") }
    static var edit: String { UiText.text("trade.edit") }
    static var deactivate: String { UiText.text("trade.deactivate") }
    static var deactivateMessage: String { UiText.text("trade.deactivate_message") }
    static var active: String { UiText.text("trade.active") }
    static var inactive: String { UiText.text("trade.inactive") }
    static var isDefault: String { UiText.text("trade.default_warehouse") }
    static var code: String { UiText.text("trade.code") }
    static var name: String { UiText.text("trade.name") }
    static var category: String { UiText.text("trade.category") }
    static var baseUnit: String { UiText.text("trade.base_unit") }
    static var minStock: String { UiText.text("trade.min_stock") }
    static var address: String { UiText.text("trade.address") }
    static var notes: String { UiText.text("trade.notes") }
    static var shelfLife: String { UiText.text("trade.shelf_life") }
    static var barcode: String { UiText.text("trade.barcode") }
    static var deposit: String { UiText.text("trade.deposit") }
    static var currency: String { UiText.text("trade.currency") }
    static var select: String { UiText.text("trade.select") }
    static var loadError: String { UiText.text("daily.error") }
    static var denied: String { UiText.text("daily.denied") }
    static var retry: String { UiText.text("daily.retry") }
    static var loading: String { UiText.text("daily.loading") }
    static var save: String { UiText.text("daily.save") }
    static var cancel: String { UiText.text("common.cancel") }
    static var writeError: String { UiText.text("trade.write_error") }
    static var writeDenied: String { UiText.text("trade.write_denied") }
    static var conflict: String { UiText.text("trade.conflict") }
    static var rejected: String { UiText.text("trade.rejected") }

    static func label(_ field: TradeField) -> String {
        switch field {
        case .code: code
        case .name: name
        case .baseUnit: baseUnit
        case .minStock: minStock
        case .shelfLife: shelfLife
        case .deposit: deposit
        }
    }

    static func issue(_ issue: TradeIssue) -> String {
        switch issue {
        case let .required(field):
            UiText.text("trade.issue_required", ["field": label(field)])
        case let .notNegative(field):
            UiText.text("trade.issue_number", ["field": label(field)])
        case .currency:
            UiText.text("trade.issue_currency")
        case let .cannotClear(field):
            UiText.text("trade.issue_clear", ["field": label(field)])
        }
    }
}
