import Foundation

/// Records of the customer screens (E65), as the server sends them. A role that only reads gets
/// no contact, tax, licence or note field.
struct CustomerContactRecord: Decodable, Equatable, Sendable {
    let fullName: String
    let title: String?
    let email: String?
    let phone: String?
    let isPrimary: Bool?
}

struct Customer: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let version: Int
    let code: String
    let kind: String
    let legalName: String
    let tradeName: String?
    let taxNumber: String?
    let taxOffice: String?
    let email: String?
    let phone: String?
    let address: String?
    let city: String?
    let country: String?
    let paymentTermDays: Int
    let alcoholLicenceNo: String?
    let alcoholLicenceExpiresOn: String?
    let status: String
    let blockReason: String?
    let notes: String?
    let contacts: [CustomerContactRecord]

    var displayName: String { tradeName ?? legalName }
}

struct CustomerDeliveryPoint: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let version: Int
    let name: String
    let address: String?
    let city: String?
    let district: String?
    let windowFrom: String?
    let windowTo: String?
    let entryNote: String?
    let active: Bool
}

struct CustomerVisitRecord: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let version: Int
    let status: String
    let plannedOn: String?
    let visitedAt: String?
    let note: String?
    let followUp: String?
    let followUpOn: String?
    let followUpDone: Bool

    /// The day of the visit: the visit time for a done visit, else the planned day.
    var day: String? {
        visitedAt.map { String($0.prefix(10)) } ?? plannedOn
    }
}

struct CustomerProductPrice: Decodable, Equatable, Identifiable, Sendable {
    let productId: String
    let productName: String
    let unitPrice: Double
    let currency: String
    let minQuantity: Int

    var id: String { productId }
}
