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
