import Foundation

/// Records of Purchasing (E73, E75), as the server sends them. The app calculates nothing:
/// every total and remaining quantity is a server value.
struct PurchasingContact: Decodable, Equatable, Sendable {
    let fullName: String
    let title: String?
    let email: String?
    let phone: String?
    let isPrimary: Bool?
}

struct PurchasingSupplier: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let version: Int
    let code: String
    let legalName: String
    let tradeName: String?
    let taxNumber: String?
    let taxOffice: String?
    let email: String?
    let phone: String?
    let website: String?
    let address: String?
    let city: String?
    let country: String?
    let currency: String
    let paymentTermDays: Int
    let status: String
    let notes: String?
    let contacts: [PurchasingContact]

    var displayName: String { tradeName ?? legalName }
}

struct PurchasingPrice: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let itemId: String
    let supplierId: String
    let supplierName: String
    let price: Double
    let currency: String
    let minQuantity: Double?
    let leadTimeDays: Int?
    let validFrom: String
    let validTo: String?
}

struct PurchasingDocument: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let kind: String
    let title: String
    let documentNo: String?
    let issuedOn: String?
    let expiresOn: String?
}

struct PurchasingItemUnit: Decodable, Equatable, Sendable {
    let unit: String
    let isPurchaseDefault: Bool?
}

struct PurchasingItem: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let code: String
    let name: String
    let baseUnit: String
    let units: [PurchasingItemUnit]

    var unitCodes: [String] {
        [baseUnit] + units.map(\.unit).filter { $0 != baseUnit }
    }

    var defaultUnit: String {
        units.first { $0.isPurchaseDefault == true }?.unit ?? baseUnit
    }
}

struct PurchasingWarehouse: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let isDefault: Bool
    let active: Bool
}

struct PurchasingOrderLine: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let itemId: String?
    let description: String
    let quantity: Double
    let unit: String
    let unitPrice: Double
    let discountPct: Double
    let taxRate: Double
    let lineTotal: Double
    let receivedQuantity: Double
}

struct PurchasingOrder: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let version: Int
    let orderNumber: String
    let supplierId: String
    let supplierName: String
    let warehouseId: String?
    let status: String
    let orderDate: String
    let expectedDate: String?
    let confirmedDate: String?
    let currency: String
    let exchangeRate: Double
    let paymentTerms: String?
    let deliveryTerms: String?
    let notes: String?
    let rejectionReason: String?
    let subtotal: Double
    let taxTotal: Double
    let totalAmount: Double
    let lines: [PurchasingOrderLine]
}

struct PurchasingPage<Item: Decodable & Sendable>: Decodable, Sendable {
    let items: [Item]
    let nextCursor: String?
}

/// The records of a list that the app read. `hasMore`: the server has records that are not here.
struct PurchasingList<Item: Equatable & Sendable>: Equatable, Sendable {
    var items: [Item] = []
    var hasMore = false

    /// Pages that one list reads at most.
    static var maxPages: Int { 10 }

    static func collect(
        page: (_ cursor: String?) async throws -> PurchasingPage<Item>
    ) async throws -> PurchasingList<Item> where Item: Decodable {
        var list = PurchasingList<Item>()
        var cursor: String?
        for _ in 0..<maxPages {
            let next = try await page(cursor)
            list.items += next.items
            cursor = next.nextCursor
            if cursor == nil { break }
        }
        list.hasMore = cursor != nil
        return list
    }

    /// Reads every page, for a list that has no more-records mark. Same rule as `readAll` of the web.
    static func collectAll(
        page: (_ cursor: String?) async throws -> PurchasingPage<Item>
    ) async throws -> [Item] where Item: Decodable {
        var items: [Item] = []
        var seen: Set<String> = []
        var cursor: String?
        repeat {
            try Task.checkCancellation()
            let next = try await page(cursor)
            items += next.items
            cursor = next.nextCursor
            // A cursor that comes again would never end the list.
            if let cursor, !seen.insert(cursor).inserted { throw PurchasingServiceError.unreadableResponse }
        } while cursor != nil
        return items
    }
}

/// Status codes of a purchase order, in the order of the work flow.
enum PurchasingOrderStatus {
    static let all = [
        "draft", "pending_approval", "approved", "sent", "confirmed",
        "partially_received", "received", "closed", "rejected", "cancelled",
    ]

    /// The steps the buyer can take from a status. The server checks every step.
    static func actions(for status: String) -> [PurchasingOrderAction] {
        switch status {
        case "draft", "rejected": [.submit, .cancel]
        case "pending_approval": [.revise, .cancel]
        case "approved": [.send, .revise, .cancel]
        case "sent": [.confirm, .revise, .cancel]
        case "confirmed": [.revise, .cancel]
        case "partially_received", "received": [.close]
        default: []
        }
    }
}

enum PurchasingOrderAction: String, CaseIterable, Identifiable, Sendable {
    case submit
    case send
    case confirm
    case revise
    case close
    case cancel

    var id: String { rawValue }
    var needsReason: Bool { self == .cancel || self == .revise }
    var needsDate: Bool { self == .confirm }
}

enum PurchasingSupplierStatus {
    static let all = ["candidate", "approved", "suspended", "passive"]
}

enum PurchasingDocumentKind {
    static let all = [
        "tax_certificate", "trade_registry", "signature_circular",
        "iso_certificate", "contract", "insurance", "other",
    ]
}
