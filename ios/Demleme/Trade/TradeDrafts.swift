import Foundation

/// A field problem that the form shows before it sends. The server checks all values again.
enum TradeIssue: Equatable, Sendable {
    case required(TradeField)
    case notNegative(TradeField)
    case currency
    /// The server keeps a number that the patch body omits, so the app cannot clear it.
    case cannotClear(TradeField)
}

enum TradeField: String, Sendable {
    case code, name
    case baseUnit = "base_unit"
    case minStock = "min_stock"
    case shelfLife = "shelf_life_days"
    case deposit = "deposit_amount"
}

struct TradeInvalid: Error, Equatable {
    let issues: [TradeIssue]
}

/// Body of a new purchase item. Unit conversions are not in this screen stage.
struct NewPurchaseItem: Equatable, Sendable {
    var code: String
    var name: String
    var baseUnit: String
    var category: String?
    var minStock: Double?
    var notes: String?
}

/// Patch of a purchase item. `nil` keeps the value; an empty text clears it.
struct PurchaseItemPatch: Equatable, Sendable {
    var name: String?
    var category: String?
    var baseUnit: String?
    var minStock: Double?
    var notes: String?
    var active: Bool?
}

struct NewWarehouse: Equatable, Sendable {
    var code: String
    var name: String
    var address: String?
    var isDefault: Bool
    var notes: String?
}

struct WarehousePatch: Equatable, Sendable {
    var name: String?
    var address: String?
    var isDefault: Bool?
    var notes: String?
    var active: Bool?
}

/// Patch of a finished product card. The screen does not change the recipe or the package.
struct FinishedProductPatch: Equatable, Sendable {
    var name: String?
    var shelfLifeDays: Int?
    var barcode: String?
    var depositAmount: Double?
    var depositCurrency: String?
    var notes: String?
    var active: Bool?
}

private enum TradeInput {
    static func trimmed(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static func optional(_ text: String) -> String? {
        let value = trimmed(text)
        return value.isEmpty ? nil : value
    }

    /// The new text when it differs from the stored one.
    static func change(_ text: String, from old: String?) -> String? {
        let value = trimmed(text)
        return value == (old ?? "") ? nil : value
    }

    static func require(_ text: String, _ field: TradeField, _ issues: inout [TradeIssue]) {
        if trimmed(text).isEmpty { issues.append(.required(field)) }
    }

    /// An amount of zero or more, or `nil` for an empty text.
    static func amount(
        _ text: String, _ field: TradeField, locale: Locale, _ issues: inout [TradeIssue]
    ) -> Double? {
        guard optional(text) != nil else { return nil }
        guard let value = DailyInput.amount(text, locale: locale), value >= 0 else {
            issues.append(.notNegative(field))
            return nil
        }
        return value
    }

    static func text(_ value: Double?, locale: Locale) -> String {
        value.map { $0.formatted(.number.grouping(.never).precision(.fractionLength(0...6)).locale(locale)) } ?? ""
    }
}

struct PurchaseItemDraft: Equatable {
    var code = ""
    var name = ""
    var category = ""
    var baseUnit = ""
    var minStock = ""
    var notes = ""
    var active = true

    init() {}

    init(_ item: PurchaseItem, locale: Locale = .current) {
        code = item.code
        name = item.name
        category = item.category ?? ""
        baseUnit = item.baseUnit
        minStock = TradeInput.text(item.minStock, locale: locale)
        notes = item.notes ?? ""
        active = item.active
    }

    func newRecord(locale: Locale = .current) throws -> NewPurchaseItem {
        var issues: [TradeIssue] = []
        TradeInput.require(code, .code, &issues)
        TradeInput.require(name, .name, &issues)
        TradeInput.require(baseUnit, .baseUnit, &issues)
        let stock = TradeInput.amount(minStock, .minStock, locale: locale, &issues)
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return NewPurchaseItem(
            code: TradeInput.trimmed(code),
            name: TradeInput.trimmed(name),
            baseUnit: TradeInput.trimmed(baseUnit),
            category: TradeInput.optional(category),
            minStock: stock,
            notes: TradeInput.optional(notes)
        )
    }

    func patch(of item: PurchaseItem, locale: Locale = .current) throws -> PurchaseItemPatch {
        var issues: [TradeIssue] = []
        TradeInput.require(name, .name, &issues)
        TradeInput.require(baseUnit, .baseUnit, &issues)
        let stock = TradeInput.amount(minStock, .minStock, locale: locale, &issues)
        if item.minStock != nil, TradeInput.optional(minStock) == nil {
            issues.append(.cannotClear(.minStock))
        }
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return PurchaseItemPatch(
            name: TradeInput.change(name, from: item.name),
            category: TradeInput.change(category, from: item.category),
            baseUnit: TradeInput.change(baseUnit, from: item.baseUnit),
            minStock: stock == item.minStock ? nil : stock,
            notes: TradeInput.change(notes, from: item.notes),
            active: active == item.active ? nil : active
        )
    }
}

struct WarehouseDraft: Equatable {
    var code = ""
    var name = ""
    var address = ""
    var isDefault = false
    var notes = ""
    var active = true

    init() {}

    init(_ warehouse: Warehouse) {
        code = warehouse.code
        name = warehouse.name
        address = warehouse.address ?? ""
        isDefault = warehouse.isDefault
        notes = warehouse.notes ?? ""
        active = warehouse.active
    }

    func newRecord() throws -> NewWarehouse {
        var issues: [TradeIssue] = []
        TradeInput.require(code, .code, &issues)
        TradeInput.require(name, .name, &issues)
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return NewWarehouse(
            code: TradeInput.trimmed(code),
            name: TradeInput.trimmed(name),
            address: TradeInput.optional(address),
            isDefault: isDefault,
            notes: TradeInput.optional(notes)
        )
    }

    func patch(of warehouse: Warehouse) throws -> WarehousePatch {
        var issues: [TradeIssue] = []
        TradeInput.require(name, .name, &issues)
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return WarehousePatch(
            name: TradeInput.change(name, from: warehouse.name),
            address: TradeInput.change(address, from: warehouse.address),
            isDefault: isDefault == warehouse.isDefault ? nil : isDefault,
            notes: TradeInput.change(notes, from: warehouse.notes),
            active: active == warehouse.active ? nil : active
        )
    }
}

struct FinishedProductDraft: Equatable {
    var name = ""
    var shelfLife = ""
    var barcode = ""
    var deposit = ""
    var currency = ""
    var notes = ""
    var active = true

    init() {}

    init(_ product: FinishedProduct, locale: Locale = .current) {
        name = product.name
        shelfLife = product.shelfLifeDays.map(String.init) ?? ""
        barcode = product.barcode ?? ""
        deposit = TradeInput.text(product.depositAmount, locale: locale)
        currency = product.depositCurrency ?? ""
        notes = product.notes ?? ""
        active = product.active
    }

    func patch(of product: FinishedProduct, locale: Locale = .current) throws -> FinishedProductPatch {
        var issues: [TradeIssue] = []
        TradeInput.require(name, .name, &issues)
        var days: Int?
        if let text = TradeInput.optional(shelfLife) {
            days = Int(text).flatMap { $0 >= 0 ? $0 : nil }
            if days == nil { issues.append(.notNegative(.shelfLife)) }
        } else if product.shelfLifeDays != nil {
            issues.append(.cannotClear(.shelfLife))
        }
        let amount = TradeInput.amount(deposit, .deposit, locale: locale, &issues)
        if product.depositAmount != nil, TradeInput.optional(deposit) == nil {
            issues.append(.cannotClear(.deposit))
        }
        let code = TradeInput.trimmed(currency).uppercased()
        if !code.isEmpty, code.count != 3 || !code.allSatisfy({ $0.isASCII && $0.isLetter }) {
            issues.append(.currency)
        }
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return FinishedProductPatch(
            name: TradeInput.change(name, from: product.name),
            shelfLifeDays: days == product.shelfLifeDays ? nil : days,
            barcode: TradeInput.change(barcode, from: product.barcode),
            depositAmount: amount == product.depositAmount ? nil : amount,
            depositCurrency: TradeInput.change(code, from: product.depositCurrency),
            notes: TradeInput.change(notes, from: product.notes),
            active: active == product.active ? nil : active
        )
    }
}
