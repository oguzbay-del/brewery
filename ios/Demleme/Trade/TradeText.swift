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
    static var loadError: String { UiText.text("purchasing.error_title") }
    static var retry: String { UiText.text("daily.retry") }
    static var loading: String { UiText.text("daily.loading") }
    static var save: String { UiText.text("daily.save") }
    static var cancel: String { UiText.text("common.cancel") }
    static var duplicate: String { UiText.text("trade.duplicate") }
    static var packageType: String { UiText.text("trade.package_type") }
    static var choose: String { UiText.text("trade.choose") }
    static var units: String { UiText.text("trade.units") }
    static var unit: String { UiText.text("trade.unit") }
    static var factor: String { UiText.text("trade.factor") }
    static var purchaseDefault: String { UiText.text("trade.purchase_default") }
    static var addUnit: String { UiText.text("trade.add_unit") }
    static var removeUnit: String { UiText.text("trade.remove_unit") }
    static var ingredient: String { UiText.text("trade.ingredient") }
    static var recipe: String { UiText.text("trade.recipe") }
    static var noLink: String { UiText.text("trade.no_link") }
    static var linked: String { UiText.text("trade.linked") }
    static var narrowSearch: String { UiText.text("trade.narrow_search") }

    static func label(_ field: TradeField) -> String {
        switch field {
        case .code: code
        case .name: name
        case .baseUnit: baseUnit
        case .minStock: minStock
        case .shelfLife: shelfLife
        case .deposit: deposit
        case .packageType: packageType
        case .unit: unit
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
        case .depositPair:
            UiText.text("trade.issue_deposit_pair")
        case .factor:
            UiText.text("trade.issue_factor")
        case .duplicateUnit:
            UiText.text("trade.issue_unit_duplicate")
        }
    }
}
