import Foundation

/// A field problem that the form shows before it sends. The server checks all values again.
enum TradeIssue: Equatable, Sendable {
    case required(TradeField)
    case notNegative(TradeField)
    case currency
    /// A deposit needs an amount and a currency together.
    case depositPair
    /// A conversion factor is a number above zero.
    case factor
    /// A unit occurs one time, and it is not the base unit.
    case duplicateUnit
}

enum TradeField: String, Sendable {
    case code, name
    case baseUnit = "base_unit"
    case minStock = "min_stock"
    case shelfLife = "shelf_life_days"
    case deposit = "deposit_amount"
    case packageType = "package_type_id"
    case unit
}

struct TradeInvalid: Error, Equatable {
    let issues: [TradeIssue]
}

/// One unit conversion row of the form.
struct TradeUnitRow: Identifiable, Equatable {
    let id = UUID()
    var unit = ""
    var factor = ""
    var isPurchaseDefault = false
}

/// Body of a new purchase item.
struct NewPurchaseItem: Equatable, Sendable {
    var code: String
    var name: String
    var baseUnit: String
    var category: String?
    var minStock: Double?
    var notes: String?
    var ingredientID: String?
    var units: [TradeUnit] = []
}

/// Patch of a purchase item. `nil` keeps the value; an empty text clears it.
struct PurchaseItemPatch: Equatable, Sendable {
    var name: String?
    var category: String?
    var baseUnit: String?
    var minStock: Double?
    var notes: String?
    var active: Bool?
    /// An empty text removes the link.
    var ingredientID: String?
    /// The server replaces all conversions with this list.
    var units: [TradeUnit]?

    /// The merge patch body.
    var fields: [String: Any] {
        var fields: [String: Any] = [:]
        if let name { fields["name"] = name }
        if let category { fields["category"] = TradeInput.cleared(category) }
        if let baseUnit { fields["base_unit"] = baseUnit }
        if let minStock { fields["min_stock"] = minStock }
        if let notes { fields["notes"] = TradeInput.cleared(notes) }
        if let active { fields["active"] = active }
        if let ingredientID { fields["ingredient_id"] = TradeInput.cleared(ingredientID) }
        if let units {
            fields["units"] = units.map {
                ["unit": $0.unit, "factor": $0.factor, "is_purchase_default": $0.isPurchaseDefault] as [String: Any]
            }
        }
        return fields
    }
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

    var fields: [String: Any] {
        var fields: [String: Any] = [:]
        if let name { fields["name"] = name }
        if let address { fields["address"] = TradeInput.cleared(address) }
        if let isDefault { fields["is_default"] = isDefault }
        if let notes { fields["notes"] = TradeInput.cleared(notes) }
        if let active { fields["active"] = active }
        return fields
    }
}

/// Body of a new finished product card.
struct NewFinishedProduct: Equatable, Sendable {
    var code: String
    var name: String
    var packageTypeID: String
    var shelfLifeDays: Int?
    var barcode: String?
    var depositAmount: Double?
    var depositCurrency: String?
    var notes: String?
    var recipeID: String?
}

/// Patch of a finished product card. The screen does not change the package.
/// For the numbers, `nil` keeps the value and `.some(nil)` clears it.
struct FinishedProductPatch: Equatable, Sendable {
    var name: String?
    var shelfLifeDays: Int??
    var barcode: String?
    var depositAmount: Double??
    var depositCurrency: String?
    var notes: String?
    var active: Bool?
    /// An empty text removes the link.
    var recipeID: String?

    var fields: [String: Any] {
        var fields: [String: Any] = [:]
        if let name { fields["name"] = name }
        if let shelfLifeDays { fields["shelf_life_days"] = shelfLifeDays.map { $0 as Any } ?? NSNull() }
        if let barcode { fields["barcode"] = TradeInput.cleared(barcode) }
        if let depositAmount { fields["deposit_amount"] = depositAmount.map { $0 as Any } ?? NSNull() }
        if let depositCurrency { fields["deposit_currency"] = TradeInput.cleared(depositCurrency) }
        if let notes { fields["notes"] = TradeInput.cleared(notes) }
        if let active { fields["active"] = active }
        if let recipeID { fields["recipe_id"] = TradeInput.cleared(recipeID) }
        return fields
    }
}

private enum TradeInput {
    /// An explicit `null` clears a field on the server.
    static func cleared(_ text: String) -> Any {
        text.isEmpty ? NSNull() : text
    }

    /// The new text when it differs from the stored one.
    static func change(_ text: String, from old: String?) -> String? {
        let value = text.cleaned
        return value == (old ?? "") ? nil : value
    }

    static func require(_ text: String, _ field: TradeField, _ issues: inout [TradeIssue]) {
        if text.cleaned.isEmpty { issues.append(.required(field)) }
    }

    /// An amount of zero or more, or `nil` for an empty text.
    static func amount(
        _ text: String, _ field: TradeField, locale: Locale, _ issues: inout [TradeIssue]
    ) -> Double? {
        guard text.nonEmpty != nil else { return nil }
        guard let value = DailyInput.amount(text, locale: locale), value >= 0 else {
            issues.append(.notNegative(field))
            return nil
        }
        return value
    }

    /// Whole days of zero or more, or `nil` for an empty text.
    static func days(_ text: String, _ issues: inout [TradeIssue]) -> Int? {
        guard let value = text.nonEmpty else { return nil }
        guard let days = Int32(value), days >= 0 else {
            issues.append(.notNegative(.shelfLife))
            return nil
        }
        return Int(days)
    }

    /// Checks the pair of deposit amount and currency. Gives the upper case code.
    static func currency(_ text: String, deposit: String, _ issues: inout [TradeIssue]) -> String {
        let code = text.cleaned.uppercased()
        if !code.isEmpty, code.count != 3 || !code.allSatisfy({ $0.isASCII && $0.isLetter }) {
            issues.append(.currency)
        } else if code.isEmpty != deposit.cleaned.isEmpty {
            issues.append(.depositPair)
        }
        return code
    }

    static func text(_ value: Double?, locale: Locale) -> String {
        value.map { $0.formatted(.number.grouping(.never).precision(.fractionLength(0...9)).locale(locale)) } ?? ""
    }

    /// The conversions of the rows. A row without unit and factor does not count.
    static func units(
        _ rows: [TradeUnitRow], baseUnit: String, locale: Locale, _ issues: inout [TradeIssue]
    ) -> [TradeUnit] {
        var seen: Set<String> = [baseUnit.cleaned.lowercased()]
        var units: [TradeUnit] = []
        for row in rows where !(row.unit.cleaned.isEmpty && row.factor.cleaned.isEmpty) {
            let unit = row.unit.cleaned
            require(unit, .unit, &issues)
            if !unit.isEmpty, !seen.insert(unit.lowercased()).inserted {
                issues.append(.duplicateUnit)
            }
            guard let factor = DailyInput.amount(row.factor, locale: locale), factor > 0 else {
                issues.append(.factor)
                continue
            }
            units.append(TradeUnit(unit: unit, factor: factor, isPurchaseDefault: row.isPurchaseDefault))
        }
        return units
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
    var ingredientID = ""
    var units: [TradeUnitRow] = []

    init() {}

    init(_ item: PurchaseItem, locale: Locale = .current) {
        code = item.code
        name = item.name
        category = item.category ?? ""
        baseUnit = item.baseUnit
        minStock = TradeInput.text(item.minStock, locale: locale)
        notes = item.notes ?? ""
        active = item.active
        ingredientID = item.ingredientId ?? ""
        units = item.units.map {
            TradeUnitRow(
                unit: $0.unit,
                factor: TradeInput.text($0.factor, locale: locale),
                isPurchaseDefault: $0.isPurchaseDefault
            )
        }
    }

    /// Only one unit is the purchase default.
    mutating func setPurchaseDefault(_ rowID: TradeUnitRow.ID, _ isDefault: Bool) {
        for index in units.indices {
            if units[index].id == rowID {
                units[index].isPurchaseDefault = isDefault
            } else if isDefault {
                units[index].isPurchaseDefault = false
            }
        }
    }

    func newRecord(locale: Locale = .current) throws -> NewPurchaseItem {
        var issues: [TradeIssue] = []
        TradeInput.require(code, .code, &issues)
        TradeInput.require(name, .name, &issues)
        TradeInput.require(baseUnit, .baseUnit, &issues)
        let stock = TradeInput.amount(minStock, .minStock, locale: locale, &issues)
        let conversions = TradeInput.units(units, baseUnit: baseUnit, locale: locale, &issues)
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return NewPurchaseItem(
            code: code.cleaned,
            name: name.cleaned,
            baseUnit: baseUnit.cleaned,
            category: category.nonEmpty,
            minStock: stock,
            notes: notes.nonEmpty,
            ingredientID: ingredientID.nonEmpty,
            units: conversions
        )
    }

    func patch(of item: PurchaseItem, locale: Locale = .current) throws -> PurchaseItemPatch {
        var issues: [TradeIssue] = []
        TradeInput.require(name, .name, &issues)
        TradeInput.require(baseUnit, .baseUnit, &issues)
        // An empty field means no reorder level, which the server keeps as zero.
        let stock = TradeInput.amount(minStock, .minStock, locale: locale, &issues) ?? 0
        let conversions = TradeInput.units(units, baseUnit: baseUnit, locale: locale, &issues)
        // Compare with the form text of the stored card, so that rounding is not a change.
        var ignored: [TradeIssue] = []
        let stored = TradeInput.units(
            PurchaseItemDraft(item, locale: locale).units, baseUnit: item.baseUnit, locale: locale, &ignored
        )
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return PurchaseItemPatch(
            name: TradeInput.change(name, from: item.name),
            category: TradeInput.change(category, from: item.category),
            baseUnit: TradeInput.change(baseUnit, from: item.baseUnit),
            minStock: stock == item.minStock ? nil : stock,
            notes: TradeInput.change(notes, from: item.notes),
            active: active == item.active ? nil : active,
            ingredientID: TradeInput.change(ingredientID, from: item.ingredientId),
            units: conversions == stored ? nil : conversions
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
            code: code.cleaned,
            name: name.cleaned,
            address: address.nonEmpty,
            isDefault: isDefault,
            notes: notes.nonEmpty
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
    var recipeID = ""

    init() {}

    init(_ product: FinishedProduct, locale: Locale = .current) {
        name = product.name
        shelfLife = product.shelfLifeDays.map(String.init) ?? ""
        barcode = product.barcode ?? ""
        deposit = TradeInput.text(product.depositAmount, locale: locale)
        currency = product.depositCurrency ?? ""
        notes = product.notes ?? ""
        active = product.active
        recipeID = product.recipeId ?? ""
    }

    func newRecord(code: String, packageTypeID: String, locale: Locale = .current) throws -> NewFinishedProduct {
        var issues: [TradeIssue] = []
        TradeInput.require(code, .code, &issues)
        TradeInput.require(name, .name, &issues)
        TradeInput.require(packageTypeID, .packageType, &issues)
        let days = TradeInput.days(shelfLife, &issues)
        let amount = TradeInput.amount(deposit, .deposit, locale: locale, &issues)
        let currencyCode = TradeInput.currency(currency, deposit: deposit, &issues)
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        return NewFinishedProduct(
            code: code.cleaned,
            name: name.cleaned,
            packageTypeID: packageTypeID,
            shelfLifeDays: days,
            barcode: barcode.nonEmpty,
            depositAmount: amount,
            depositCurrency: currencyCode.nonEmpty,
            notes: notes.nonEmpty,
            recipeID: recipeID.nonEmpty
        )
    }

    func patch(of product: FinishedProduct, locale: Locale = .current) throws -> FinishedProductPatch {
        var issues: [TradeIssue] = []
        TradeInput.require(name, .name, &issues)
        let days = TradeInput.days(shelfLife, &issues)
        let amount = TradeInput.amount(deposit, .deposit, locale: locale, &issues)
        let currencyCode = TradeInput.currency(currency, deposit: deposit, &issues)
        guard issues.isEmpty else { throw TradeInvalid(issues: issues) }
        var patch = FinishedProductPatch(
            name: TradeInput.change(name, from: product.name),
            barcode: TradeInput.change(barcode, from: product.barcode),
            depositCurrency: TradeInput.change(currencyCode, from: product.depositCurrency),
            notes: TradeInput.change(notes, from: product.notes),
            active: active == product.active ? nil : active,
            recipeID: TradeInput.change(recipeID, from: product.recipeId)
        )
        if days != product.shelfLifeDays { patch.shelfLifeDays = .some(days) }
        if amount != product.depositAmount { patch.depositAmount = .some(amount) }
        return patch
    }
}
