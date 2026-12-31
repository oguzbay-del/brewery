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

    /// The day of the visit in the contract form: the visit time in the time zone of the device
    /// for a done visit, else the planned day.
    func day(in timeZone: TimeZone = .current) -> String? {
        guard let visitedAt, let time = try? RFC3339DateTranscoder().decode(visitedAt) else { return plannedOn }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let parts = calendar.dateComponents([.year, .month, .day], from: time)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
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
