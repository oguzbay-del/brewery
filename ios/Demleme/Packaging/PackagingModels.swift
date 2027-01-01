import Foundation

/// Records of the packaging work orders (E77), as the server sends them.
struct PackagingOrderMaterial: Decodable, Equatable, Identifiable, Sendable {
    let purchaseItemId: String
    let itemName: String
    let quantity: Double
    let unit: String
    let consumedQuantity: Double?

    var id: String { purchaseItemId }
}

struct PackagingOrder: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let version: Int
    let code: String
    let finishedProductId: String
    let productName: String
    let batchId: String?
    let sourceVesselId: String?
    let plannedQuantity: Int
    let plannedVolumeL: Double?
    let plannedOn: String?
    let status: String
    let actualQuantity: Int?
    let actualVolumeL: Double?
    let lossL: Double?
    let notes: String?
    /// Empty in the list.
    let materials: [PackagingOrderMaterial]

    var actions: [PackagingOrderAction] {
        switch status {
        case "open": [.start, .complete, .cancel]
        case "in_progress": [.complete, .cancel]
        default: []
        }
    }
}

enum PackagingOrderAction: String, Identifiable, Sendable {
    case start
    case complete
    case cancel

    var id: String { rawValue }
}

enum PackagingOrderStatus {
    static let all = ["open", "in_progress", "done", "cancelled"]
}

struct PackagingChoice: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
}

/// What the form of a new order offers. A list that the role cannot read stays empty.
struct PackagingChoices: Equatable, Sendable {
    var products: [PackagingChoice] = []
    var vessels: [PackagingChoice] = []
    var batches: [PackagingChoice] = []
    var items: [PurchasingItem] = []
    /// Why there is no material to choose.
    var itemsFailure: PurchasingFailure?
}

struct PackagingMaterialDraft: Equatable, Identifiable, Sendable {
    let id = UUID()
    var itemID = ""
    var quantity = ""
    var unit = ""

    var isComplete: Bool {
        !itemID.isEmpty && !unit.isEmpty && DailyInput.positiveNumber(quantity) != nil
    }
}

struct PackagingOrderDraft: Equatable, Sendable {
    var code = ""
    var productID = ""
    var plannedQuantity = ""
    var plannedVolume = ""
    var hasDate = false
    var date = Date()
    var batchID = ""
    var vesselID = ""
    var notes = ""
    var materials: [PackagingMaterialDraft] = []

    var isComplete: Bool {
        !code.cleaned.isEmpty && !productID.isEmpty
            && (Int32(plannedQuantity.cleaned) ?? 0) > 0
            && !DailyInput.isUnreadableAmount(plannedVolume)
            && materials.allSatisfy(\.isComplete)
    }
}

/// Values of the `complete` step. The server takes the material from stock.
struct PackagingCompletion: Equatable, Sendable {
    var quantity = ""
    var volume = ""
    var loss = ""
    /// Used quantity of each material, by purchase item.
    var used: [String: String] = [:]

    init() {}

    init(_ order: PackagingOrder) {
        quantity = String(order.plannedQuantity)
        used = Dictionary(
            order.materials.map { ($0.purchaseItemId, PurchasingFormat.input($0.quantity)) },
            uniquingKeysWith: { first, _ in first }
        )
    }

    var isComplete: Bool {
        guard let count = Int32(quantity.cleaned), count >= 0 else { return false }
        return !DailyInput.isUnreadableAmount(volume) && !DailyInput.isUnreadableAmount(loss)
            && used.values.allSatisfy { (DailyInput.amount($0) ?? -1) >= 0 }
    }
}
