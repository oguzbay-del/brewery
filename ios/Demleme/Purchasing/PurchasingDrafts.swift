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
}

extension String {
    var cleaned: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    /// `nil` when the field is empty.
    var nonEmpty: String? { cleaned.isEmpty ? nil : cleaned }
}
