import Foundation

/// Stage 1 cards of the purchasing and sales plan (#2283). The fields are the columns that
/// `sunucu/crates/api/src/trade_master.rs` answers. The generated client does not have these
/// operations yet, so these types belong to the app.
protocol TradeRecord: Identifiable, Equatable, Sendable {
    var id: UUID { get }
    var code: String { get }
    var name: String { get }
    var active: Bool { get }
    var version: Int { get }
}

struct PurchaseItem: TradeRecord {
    let id: UUID
    var code: String
    var name: String
    var category: String?
    var baseUnit: String
    var minStock: Double?
    var active: Bool = true
    var notes: String?
    var version: Int = 1
}

struct Warehouse: TradeRecord {
    let id: UUID
    var code: String
    var name: String
    var address: String?
    var isDefault: Bool = false
    var active: Bool = true
    var notes: String?
    var version: Int = 1
}

struct FinishedProduct: TradeRecord {
    let id: UUID
    var code: String
    var name: String
    var recipeID: UUID?
    var packageTypeID: UUID
    var shelfLifeDays: Int?
    var barcode: String?
    var depositAmount: Double?
    var depositCurrency: String?
    var active: Bool = true
    var notes: String?
    var version: Int = 1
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
