import Foundation

/// Form values of the Purchasing screens. The server validates every value.
struct PurchasingSupplierDraft: Equatable, Sendable {
    var code = ""
    var legalName = ""
    var tradeName = ""
    var taxNumber = ""
    var taxOffice = ""
    var email = ""
    var phone = ""
    var website = ""
    var address = ""
    var city = ""
    var country = ""
    var currency = "TRY"
    var paymentTermDays = ""
    var status = "candidate"
    var notes = ""
    var contactName = ""
    var contactPhone = ""
    var contactEmail = ""
    /// Contacts after the first one. The form keeps them as they are.
    var otherContacts: [PurchasingContact] = []
    var firstContactTitle: String?
    var firstContactPrimary: Bool?

    init() {}

    init(_ supplier: PurchasingSupplier) {
        code = supplier.code
        legalName = supplier.legalName
        tradeName = supplier.tradeName ?? ""
        taxNumber = supplier.taxNumber ?? ""
        taxOffice = supplier.taxOffice ?? ""
        email = supplier.email ?? ""
        phone = supplier.phone ?? ""
        website = supplier.website ?? ""
        address = supplier.address ?? ""
        city = supplier.city ?? ""
        country = supplier.country ?? ""
        currency = supplier.currency
        paymentTermDays = String(supplier.paymentTermDays)
        status = supplier.status
        notes = supplier.notes ?? ""
        if let first = supplier.contacts.first {
            contactName = first.fullName
            contactPhone = first.phone ?? ""
            contactEmail = first.email ?? ""
            firstContactTitle = first.title
            firstContactPrimary = first.isPrimary
            otherContacts = Array(supplier.contacts.dropFirst())
        }
    }

    var isComplete: Bool {
        !code.cleaned.isEmpty && !legalName.cleaned.isEmpty && !currency.cleaned.isEmpty
            && (paymentTermDays.cleaned.isEmpty || Int32(paymentTermDays.cleaned) != nil)
    }

    var contacts: [PurchasingContact] {
        guard !contactName.cleaned.isEmpty else { return otherContacts }
        let first = PurchasingContact(
            fullName: contactName.cleaned,
            title: firstContactTitle,
            email: contactEmail.nonEmpty,
            phone: contactPhone.nonEmpty,
            isPrimary: firstContactPrimary ?? true
        )
        return [first] + otherContacts
    }

    /// The merge patch of a change. An explicit `null` clears the field.
    var mergePatch: [String: Any] {
        let people: [[String: Any]] = contacts.map { contact in
            var value: [String: Any] = ["full_name": contact.fullName]
            if let title = contact.title { value["title"] = title }
            if let email = contact.email { value["email"] = email }
            if let phone = contact.phone { value["phone"] = phone }
            if let primary = contact.isPrimary { value["is_primary"] = primary }
            return value
        }
        var patch: [String: Any] = [
            "code": code.cleaned,
            "legal_name": legalName.cleaned,
            "currency": currency.cleaned.uppercased(),
            "status": status,
            "contacts": people,
        ]
        let optional = [
            "trade_name": tradeName, "tax_number": taxNumber, "tax_office": taxOffice,
            "email": email, "phone": phone, "website": website,
            "address": address, "city": city, "country": country, "notes": notes,
        ]
        for (name, value) in optional {
            patch[name] = value.nonEmpty.map { $0 as Any } ?? NSNull()
        }
        // `null` sets the default of the server (0 days).
        patch["payment_term_days"] = Int(paymentTermDays.cleaned).map { $0 as Any } ?? NSNull()
        return patch
    }
}

struct PurchasingPriceDraft: Equatable, Sendable {
    var itemID = ""
    var price = ""
    var currency = "TRY"
    var minQuantity = ""
    var leadTimeDays = ""
    var validFrom = Date()

    var isComplete: Bool {
        !itemID.isEmpty && DailyInput.amount(price) != nil && !currency.cleaned.isEmpty
            && (minQuantity.cleaned.isEmpty || DailyInput.amount(minQuantity) != nil)
            && (leadTimeDays.cleaned.isEmpty || Int32(leadTimeDays.cleaned) != nil)
    }
}

struct PurchasingDocumentDraft: Equatable, Sendable {
    var kind = "contract"
    var title = ""
    var documentNo = ""
    var hasExpiry = false
    var expiresOn = Date()

    var isComplete: Bool { !title.cleaned.isEmpty }
}

struct PurchasingLineDraft: Equatable, Identifiable, Sendable {
    let id: UUID
    var itemID = ""
    var description = ""
    var quantity = ""
    var unit = ""
    var unitPrice = ""
    var discount = ""
    var taxRate = ""

    init(id: UUID = UUID()) {
        self.id = id
    }

    init(_ line: PurchasingOrderLine) {
        id = UUID()
        itemID = line.itemId ?? ""
        description = line.description
        quantity = PurchasingFormat.input(line.quantity)
        unit = line.unit
        unitPrice = PurchasingFormat.input(line.unitPrice)
        discount = PurchasingFormat.input(line.discountPct)
        taxRate = PurchasingFormat.input(line.taxRate)
    }

    var isComplete: Bool {
        (!itemID.isEmpty || !description.cleaned.isEmpty)
            && DailyInput.amount(quantity) != nil && !unit.cleaned.isEmpty
            && DailyInput.amount(unitPrice) != nil
            && (discount.cleaned.isEmpty || DailyInput.amount(discount) != nil)
            && (taxRate.cleaned.isEmpty || DailyInput.amount(taxRate) != nil)
    }
}

struct PurchasingOrderDraft: Equatable, Sendable {
    var supplierID = ""
    var warehouseID = ""
    var currency = "TRY"
    var exchangeRate = ""
    var hasExpectedDate = false
    var expectedDate = Date()
    /// Kept from the order that the form edits; `nil` for a new order.
    var orderDate: String?
    var paymentTerms = ""
    var deliveryTerms = ""
    var notes = ""
    var lines: [PurchasingLineDraft] = [PurchasingLineDraft()]

    init() {}

    init(_ order: PurchasingOrder) {
        supplierID = order.supplierId
        warehouseID = order.warehouseId ?? ""
        currency = order.currency
        exchangeRate = PurchasingFormat.input(order.exchangeRate)
        if let text = order.expectedDate, let date = PurchasingFormat.date(from: text) {
            hasExpectedDate = true
            expectedDate = date
        }
        orderDate = order.orderDate
        paymentTerms = order.paymentTerms ?? ""
        deliveryTerms = order.deliveryTerms ?? ""
        notes = order.notes ?? ""
        lines = order.lines.map { PurchasingLineDraft($0) }
    }

    var isComplete: Bool {
        !supplierID.isEmpty && !currency.cleaned.isEmpty
            && (exchangeRate.cleaned.isEmpty || DailyInput.amount(exchangeRate) != nil)
            && !lines.isEmpty && lines.allSatisfy(\.isComplete)
    }

    /// The merge patch of a change. An explicit `null` clears the field.
    var mergePatch: [String: Any] {
        let rows: [[String: Any]] = lines.map { line in
            var value: [String: Any] = [
                "quantity": DailyInput.amount(line.quantity) ?? 0,
                "unit": line.unit.cleaned,
                "unit_price": DailyInput.amount(line.unitPrice) ?? 0,
            ]
            if let item = line.itemID.nonEmpty { value["item_id"] = item }
            if let text = line.description.nonEmpty { value["description"] = text }
            if let discount = DailyInput.amount(line.discount) { value["discount_pct"] = discount }
            if let tax = DailyInput.amount(line.taxRate) { value["tax_rate"] = tax }
            return value
        }
        var patch: [String: Any] = [
            "supplier_id": supplierID,
            "currency": currency.cleaned.uppercased(),
            "lines": rows,
        ]
        let expected = hasExpectedDate ? PurchasingFormat.string(from: expectedDate) : ""
        let optional = [
            "warehouse_id": warehouseID, "expected_date": expected,
            "payment_terms": paymentTerms, "delivery_terms": deliveryTerms, "notes": notes,
        ]
        for (name, value) in optional {
            patch[name] = value.nonEmpty.map { $0 as Any } ?? NSNull()
        }
        // `null` sets the default of the server (rate 1).
        patch["exchange_rate"] = DailyInput.amount(exchangeRate).map { $0 as Any } ?? NSNull()
        return patch
    }
}

extension String {
    var cleaned: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    /// `nil` when the field is empty.
    var nonEmpty: String? { cleaned.isEmpty ? nil : cleaned }
}
