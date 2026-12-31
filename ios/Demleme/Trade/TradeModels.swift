import Foundation

/// Stage 1 cards of the purchasing and sales plan (#2283), as `trade_master.rs` answers them.
/// The services decode them with `convertFromSnakeCase` (`recipe_id` is `recipeId`).
protocol TradeRecord: Decodable, Identifiable, Equatable, Sendable {
    var id: String { get }
    var code: String { get }
    var name: String { get }
    var active: Bool { get }
    var version: Int { get }
}

/// A unit conversion of a purchase item: 1 `unit` is `factor` base units.
struct TradeUnit: Codable, Equatable, Sendable {
    var unit: String
    var factor: Double
    var isPurchaseDefault: Bool = false
}

/// A card that a link field can point to: an ingredient or a recipe.
struct TradeLinkOption: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    var manufacturer: String?
}

enum TradeLinkKind: Sendable {
    case ingredient, recipe
}

struct PurchaseItem: TradeRecord {
    let id: String
    var code: String
    var name: String
    var category: String?
    var baseUnit: String
    var minStock: Double
    var active: Bool = true
    var notes: String?
    var version: Int = 1
    var ingredientId: String?
    var units: [TradeUnit] = []
}

struct Warehouse: TradeRecord {
    let id: String
    var code: String
    var name: String
    var address: String?
    var isDefault: Bool = false
    var active: Bool = true
    var notes: String?
    var version: Int = 1
}

struct FinishedProduct: TradeRecord {
    let id: String
    var code: String
    var name: String
    var recipeId: String?
    var packageTypeId: String
    var shelfLifeDays: Int?
    var barcode: String?
    var depositAmount: Double?
    var depositCurrency: String?
    var active: Bool = true
    var notes: String?
    var version: Int = 1
}

/// A package type that a new finished product can use.
struct TradePackageType: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
}

/// Query of a list: the search text, the active filter and the keyset cursor.
struct TradeQuery: Equatable, Sendable {
    var search: String?
    var active: Bool?
    var cursor: String?
}

struct TradePage<Record: Sendable>: Sendable {
    var items: [Record]
    var nextCursor: String?
}
