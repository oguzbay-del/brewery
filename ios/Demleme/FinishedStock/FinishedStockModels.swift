import Foundation

/// Finished goods (E68, #2268), as `finished_stock.rs` answers them.
/// The service decodes them with `convertFromSnakeCase`.
struct FinishedLot: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    var finishedProductId: String?
    var productName: String?
    var lotCode: String
    var packagedAt: String
    var expiresOn: String?
    var warehouseId: String?
    var quantity: Int
    var status: String
    var notes: String?
    var version: Int
}

struct FinishedMovement: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let kind: String
    let quantity: Int
    let occurredAt: String
    var reason: String?
}

struct FinishedContainer: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let serialNumber: String
}

/// A lot with its movements and containers. The server sends the lot fields at the top level.
struct FinishedLotDetail: Decodable, Equatable, Sendable {
    let lot: FinishedLot
    let movements: [FinishedMovement]
    let containers: [FinishedContainer]

    private enum CodingKeys: String, CodingKey {
        case movements, containers
    }

    init(lot: FinishedLot, movements: [FinishedMovement] = [], containers: [FinishedContainer] = []) {
        self.lot = lot
        self.movements = movements
        self.containers = containers
    }

    init(from decoder: any Decoder) throws {
        lot = try FinishedLot(from: decoder)
        let values = try decoder.container(keyedBy: CodingKeys.self)
        movements = try values.decode([FinishedMovement].self, forKey: .movements)
        containers = try values.decode([FinishedContainer].self, forKey: .containers)
    }
}

/// The stock of one product in one warehouse.
struct FinishedStockRow: Decodable, Identifiable, Equatable, Sendable {
    var finishedProductId: String?
    var productName: String?
    var warehouseId: String?
    let sellable: Int
    let quarantine: Int
    let blocked: Int

    var id: String { "\(finishedProductId ?? "-")/\(warehouseId ?? "-")" }
}

enum FinishedLotStatusCode {
    static let all = ["quarantine", "sellable", "blocked", "destroyed"]

    /// The status steps that the screen offers. This only shows or hides buttons; the server
    /// checks the step and the permission.
    static func steps(from status: String, canManage: Bool, canRelease: Bool) -> [String] {
        var steps: [String] = []
        if canRelease && (status == "quarantine" || status == "blocked") { steps.append("sellable") }
        if (canRelease || canManage) && (status == "quarantine" || status == "sellable") { steps.append("blocked") }
        if canManage && (status == "quarantine" || status == "blocked") { steps.append("destroyed") }
        return steps
    }
}

/// The input of a correction: a signed number of packages and its reason.
struct FinishedAdjustmentDraft: Equatable, Sendable {
    var quantity = ""
    var reason = ""

    /// `nil` for a value that is not a whole number, or zero, or too large.
    var packages: Int? {
        guard let value = Int(quantity.cleaned), value != 0, abs(value) <= 1_000_000 else { return nil }
        return value
    }

    var isComplete: Bool { packages != nil && reason.nonEmpty != nil }
}

/// The input of a new lot. One packaging line makes one lot; the server checks the product.
struct FinishedLotCreateDraft: Equatable, Sendable {
    var lineID = ""
    var productID = ""
    var warehouseID = ""
    /// Off: the server takes the shelf life of the product.
    var hasExpiry = false
    var expiresOn = Date()
    var notes = ""

    var isComplete: Bool {
        UUID(uuidString: lineID.cleaned) != nil && !productID.isEmpty && notes.count <= 2000
    }

    var body: Components.Schemas.NewFinishedLot {
        .init(
            expires_on: hasExpiry ? PurchasingFormat.string(from: expiresOn) : nil,
            finished_product_id: productID,
            notes: notes.nonEmpty,
            packaging_run_line_id: lineID.cleaned.lowercased(),
            warehouse_id: warehouseID.nonEmpty
        )
    }
}

/// The fields of a lot that a correction can change. Empty text: no value.
struct FinishedLotFields: Equatable, Sendable {
    var warehouseID = ""
    var expiresOn = ""
    var notes = ""

    init(warehouseID: String = "", expiresOn: String = "", notes: String = "") {
        self.warehouseID = warehouseID
        self.expiresOn = expiresOn
        self.notes = notes
    }

    init(lot: FinishedLot) {
        self.init(warehouseID: lot.warehouseId ?? "", expiresOn: lot.expiresOn ?? "", notes: lot.notes ?? "")
    }
}

/// An edit of a lot: what the form started with and what the user has now. Only a changed field
/// is sent, so a field that somebody else changed stays.
struct FinishedLotEditor: Equatable, Sendable {
    private(set) var base: FinishedLotFields
    private(set) var version: Int
    var fields: FinishedLotFields

    init(lot: FinishedLot) {
        base = FinishedLotFields(lot: lot)
        version = lot.version
        fields = base
    }

    var hasChanges: Bool { fields != base }

    /// The merge patch. `NSNull` clears a field.
    var patch: [String: Any] {
        var patch: [String: Any] = [:]
        if fields.warehouseID != base.warehouseID {
            patch["warehouse_id"] = fields.warehouseID.nonEmpty.map { $0 as Any } ?? NSNull()
        }
        if fields.expiresOn != base.expiresOn {
            patch["expires_on"] = fields.expiresOn.nonEmpty.map { $0 as Any } ?? NSNull()
        }
        if fields.notes != base.notes {
            patch["notes"] = fields.notes.nonEmpty.map { $0 as Any } ?? NSNull()
        }
        return patch
    }

    /// After a new read: the fields of the user stay, the others take the server values.
    mutating func rebase(onto lot: FinishedLot) {
        let next = FinishedLotFields(lot: lot)
        if fields.warehouseID == base.warehouseID { fields.warehouseID = next.warehouseID }
        if fields.expiresOn == base.expiresOn { fields.expiresOn = next.expiresOn }
        if fields.notes == base.notes { fields.notes = next.notes }
        base = next
        version = lot.version
    }
}

/// Finds the product card of a scanned barcode.
enum FinishedBarcode {
    static func product(for code: String, in products: [FinishedProduct]) -> FinishedProduct? {
        let wanted = normalized(SupplierBarcode.read(code).gtin ?? code)
        guard !wanted.isEmpty else { return nil }
        return products.first { $0.barcode.map(normalized) == wanted }
    }

    /// A camera gives a 12 digit code with leading zeros, so zeros do not count.
    private static func normalized(_ code: String) -> String {
        let text = code.cleaned
        guard !text.isEmpty, text.allSatisfy(\.isNumber) else { return text }
        return String(text.drop { $0 == "0" })
    }
}
