import Foundation

/// Text of the customer screens (E65), from the catalog group `customers`.
enum CustomerText {
    static func text(_ key: String) -> String {
        UiText.text("customers.\(key)")
    }

    /// Name of a status or kind code; an unknown code shows as it is.
    static func code(_ prefix: String, _ value: String) -> String {
        UiText.text("customers.\(prefix)_\(value)", fallback: value)
    }
}

enum CustomerCodes {
    static let kinds = ["dealer", "distributor", "bar", "restaurant", "hotel", "market", "event"]
    static let statuses = ["candidate", "active", "blocked", "passive"]
    static let visitStatuses = ["planned", "done", "cancelled"]
}

/// What the screens show and let the user do. It only shapes the interface; the server checks
/// each request. The iPhone reads and adds a visit note only.
struct CustomerAccess: Equatable, Sendable {
    let canEdit: Bool
    let canAddVisit: Bool
    /// The sales office sets the kind and opens the shipping of a blocked customer.
    let isOffice: Bool
    /// Contacts, notes and visits are closed to a role that only reads.
    let seesPersonal: Bool
    let canSeePrices: Bool
    let isPhone: Bool

    init(permissions: Set<String>, isPhone: Bool) {
        let manage = permissions.contains("sales.manage")
        let office = permissions.contains("sales.approve")
        self.isPhone = isPhone
        canEdit = manage && !isPhone
        canAddVisit = manage
        isOffice = office
        seesPersonal = manage || office
        canSeePrices = manage
    }
}
