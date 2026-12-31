import Foundation

/// Form values of the customer screens. The server validates every value.
protocol CustomerFormDraft: Equatable, Sendable {
    var isComplete: Bool { get }
    /// Why the form refuses to save these values; `nil` when it does not.
    var problem: String? { get }
    /// Takes the new server value of each field that the user did not change.
    mutating func rebase(from old: Self, to new: Self)
}

extension CustomerFormDraft {
    var problem: String? { nil }

    mutating func take<Value: Equatable>(_ field: WritableKeyPath<Self, Value>, _ old: Self, _ new: Self) {
        if self[keyPath: field] == old[keyPath: field] {
            self[keyPath: field] = new[keyPath: field]
        }
    }
}

struct CustomerDraft: CustomerFormDraft {
    var code = ""
    var kind = "bar"
    var legalName = ""
    var tradeName = ""
    var taxNumber = ""
    var taxOffice = ""
    var email = ""
    var phone = ""
    var address = ""
    var city = ""
    var country = ""
    var paymentTermDays = ""
    var licenceNo = ""
    /// Contract form of a date; empty is no date.
    var licenceExpiresOn = ""
    var status = "candidate"
    var blockReason = ""
    var notes = ""
    var contactName = ""
    var contactPhone = ""
    var contactEmail = ""
    var firstContactTitle: String?
    var firstContactPrimary: Bool?
    /// Contacts after the first one. The form keeps them as they are.
    var otherContacts: [CustomerContactRecord] = []

    init() {}

    init(_ customer: Customer) {
        code = customer.code
        kind = customer.kind
        legalName = customer.legalName
        tradeName = customer.tradeName ?? ""
        taxNumber = customer.taxNumber ?? ""
        taxOffice = customer.taxOffice ?? ""
        email = customer.email ?? ""
        phone = customer.phone ?? ""
        address = customer.address ?? ""
        city = customer.city ?? ""
        country = customer.country ?? ""
        paymentTermDays = String(customer.paymentTermDays)
        licenceNo = customer.alcoholLicenceNo ?? ""
        licenceExpiresOn = customer.alcoholLicenceExpiresOn ?? ""
        status = customer.status
        blockReason = customer.blockReason ?? ""
        notes = customer.notes ?? ""
        if let first = customer.contacts.first {
            contactName = first.fullName
            contactPhone = first.phone ?? ""
            contactEmail = first.email ?? ""
            firstContactTitle = first.title
            firstContactPrimary = first.isPrimary
            otherContacts = Array(customer.contacts.dropFirst())
        }
    }

    var isComplete: Bool {
        !code.cleaned.isEmpty && !legalName.cleaned.isEmpty
            && (paymentTermDays.cleaned.isEmpty || Int32(paymentTermDays.cleaned) != nil)
            && (status != "blocked" || !blockReason.cleaned.isEmpty)
    }

    /// A phone or an email without a name would be lost.
    var problem: String? {
        let hasDetail = contactPhone.nonEmpty != nil || contactEmail.nonEmpty != nil
        return contactName.nonEmpty == nil && hasDetail ? CustomerText.text("error_contact_name") : nil
    }

    var contacts: [CustomerContactRecord] {
        guard !contactName.cleaned.isEmpty else { return otherContacts }
        let first = CustomerContactRecord(
            fullName: contactName.cleaned,
            title: firstContactTitle,
            email: contactEmail.nonEmpty,
            phone: contactPhone.nonEmpty,
            isPrimary: firstContactPrimary ?? true
        )
        return [first] + otherContacts
    }

    var body: Components.Schemas.NewCustomer {
        Components.Schemas.NewCustomer(
            address: address.nonEmpty,
            alcohol_licence_expires_on: licenceExpiresOn.nonEmpty,
            alcohol_licence_no: licenceNo.nonEmpty,
            block_reason: status == "blocked" ? blockReason.nonEmpty : nil,
            city: city.nonEmpty,
            code: code.cleaned,
            contacts: contacts.map {
                Components.Schemas.CustomerContact(
                    email: $0.email,
                    full_name: $0.fullName,
                    is_primary: $0.isPrimary,
                    phone: $0.phone,
                    title: $0.title
                )
            },
            country: country.nonEmpty?.uppercased(),
            email: email.nonEmpty,
            kind: kind,
            legal_name: legalName.cleaned,
            notes: notes.nonEmpty,
            payment_term_days: Int32(paymentTermDays.cleaned),
            phone: phone.nonEmpty,
            status: status,
            tax_number: taxNumber.nonEmpty,
            tax_office: taxOffice.nonEmpty,
            trade_name: tradeName.nonEmpty
        )
    }

    mutating func rebase(from old: Self, to new: Self) {
        take(\.code, old, new)
        take(\.kind, old, new)
        take(\.legalName, old, new)
        take(\.tradeName, old, new)
        take(\.taxNumber, old, new)
        take(\.taxOffice, old, new)
        take(\.email, old, new)
        take(\.phone, old, new)
        take(\.address, old, new)
        take(\.city, old, new)
        take(\.country, old, new)
        take(\.paymentTermDays, old, new)
        take(\.licenceNo, old, new)
        take(\.licenceExpiresOn, old, new)
        take(\.status, old, new)
        take(\.blockReason, old, new)
        take(\.notes, old, new)
        rebaseContacts(from: old, to: new)
    }

    /// The form contact is one person: its fields never merge with another person. When the user
    /// changed it, it stays whole, and the other persons come from the new server list.
    private mutating func rebaseContacts(from old: Self, to new: Self) {
        guard new.contacts != old.contacts else { return }
        let edited = contactName != old.contactName || contactPhone != old.contactPhone
            || contactEmail != old.contactEmail
        guard edited else {
            contactName = new.contactName
            contactPhone = new.contactPhone
            contactEmail = new.contactEmail
            firstContactTitle = new.firstContactTitle
            firstContactPrimary = new.firstContactPrimary
            otherContacts = new.otherContacts
            return
        }
        var others = new.contacts
        if let index = others.firstIndex(where: { $0.fullName == old.contactName }) {
            others.remove(at: index)
        }
        otherContacts = others.map {
            CustomerContactRecord(
                fullName: $0.fullName, title: $0.title, email: $0.email, phone: $0.phone, isPrimary: false
            )
        }
    }
}

/// The position of a point is not in the form; a change keeps it.
struct DeliveryPointDraft: CustomerFormDraft {
    var name = ""
    var address = ""
    var city = ""
    var district = ""
    var windowFrom = ""
    var windowTo = ""
    var entryNote = ""
    var active = true

    init() {}

    init(_ point: CustomerDeliveryPoint) {
        name = point.name
        address = point.address ?? ""
        city = point.city ?? ""
        district = point.district ?? ""
        windowFrom = point.windowFrom ?? ""
        windowTo = point.windowTo ?? ""
        entryNote = point.entryNote ?? ""
        active = point.active
    }

    var isComplete: Bool {
        !name.cleaned.isEmpty && windowFrom.cleaned.isEmpty == windowTo.cleaned.isEmpty
    }

    var body: Components.Schemas.NewDeliveryPoint {
        Components.Schemas.NewDeliveryPoint(
            active: active,
            address: address.nonEmpty,
            city: city.nonEmpty,
            district: district.nonEmpty,
            entry_note: entryNote.nonEmpty,
            name: name.cleaned,
            window_from: windowFrom.nonEmpty,
            window_to: windowTo.nonEmpty
        )
    }

    mutating func rebase(from old: Self, to new: Self) {
        take(\.name, old, new)
        take(\.address, old, new)
        take(\.city, old, new)
        take(\.district, old, new)
        take(\.windowFrom, old, new)
        take(\.windowTo, old, new)
        take(\.entryNote, old, new)
        take(\.active, old, new)
    }
}

/// The server sets the visit time of a done visit.
struct CustomerVisitDraft: CustomerFormDraft {
    var status = "done"
    var plannedOn = ""
    var note = ""
    var followUp = ""
    var followUpOn = ""
    var followUpDone = false
    /// A quick note (iPhone): the note is necessary.
    var needsNote = false

    init(needsNote: Bool = false) {
        self.needsNote = needsNote
    }

    init(_ visit: CustomerVisitRecord) {
        status = visit.status
        plannedOn = visit.plannedOn ?? ""
        note = visit.note ?? ""
        followUp = visit.followUp ?? ""
        followUpOn = visit.followUpOn ?? ""
        followUpDone = visit.followUpDone
    }

    var isComplete: Bool {
        (status != "planned" || !plannedOn.isEmpty) && (!needsNote || !note.cleaned.isEmpty)
    }

    var body: Components.Schemas.NewCustomerVisit {
        let hasTask = followUp.nonEmpty != nil
        return Components.Schemas.NewCustomerVisit(
            follow_up: followUp.nonEmpty,
            follow_up_done: hasTask && followUpDone,
            follow_up_on: hasTask ? followUpOn.nonEmpty : nil,
            note: note.nonEmpty,
            planned_on: plannedOn.nonEmpty,
            status: status
        )
    }

    mutating func rebase(from old: Self, to new: Self) {
        take(\.status, old, new)
        take(\.plannedOn, old, new)
        take(\.note, old, new)
        take(\.followUp, old, new)
        take(\.followUpOn, old, new)
        take(\.followUpDone, old, new)
    }
}

enum CustomerMergePatch {
    /// The fields that differ between two request bodies. An explicit `null` clears a field.
    static func data(from old: some Encodable, to new: some Encodable) throws -> Data {
        let before = try object(old)
        let after = try object(new)
        var patch: [String: Any] = [:]
        for name in Set(before.keys).union(after.keys) {
            let value = after[name] ?? NSNull()
            if !NSArray(object: before[name] ?? NSNull()).isEqual(to: [value]) {
                patch[name] = value
            }
        }
        return try JSONSerialization.data(withJSONObject: patch, options: .sortedKeys)
    }

    private static func object(_ value: some Encodable) throws -> [String: Any] {
        let data = try JSONEncoder().encode(value)
        return try JSONSerialization.jsonObject(with: data) as? [String: Any] ?? [:]
    }
}
