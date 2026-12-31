import SwiftUI

struct SupplierFormView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft: PurchasingSupplierDraft
    @State private var writer = PurchasingWriter()
    let service: any PurchasingService
    let supplier: PurchasingSupplier?

    init(service: any PurchasingService, supplier: PurchasingSupplier?) {
        self.service = service
        self.supplier = supplier
        _draft = State(initialValue: supplier.map { PurchasingSupplierDraft($0) } ?? PurchasingSupplierDraft())
    }

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: writer.failure)
                identity
                address
                terms
                contact
            }
            .navigationTitle(PurchasingText.text(supplier == nil ? "new_supplier" : "edit"))
            .toolbar {
                PurchasingFormToolbar(canSave: draft.isComplete && !writer.isSaving, cancel: { dismiss() }, save: save)
            }
        }
        .newRetryDraft("supplier_create")
    }

    private var identity: some View {
        Section {
            PurchasingFieldRow(key: "code", value: $draft.code)
            PurchasingFieldRow(key: "legal_name", value: $draft.legalName)
            PurchasingFieldRow(key: "trade_name", value: $draft.tradeName)
            PurchasingFieldRow(key: "tax_number", value: $draft.taxNumber)
            PurchasingFieldRow(key: "tax_office", value: $draft.taxOffice)
            Picker(PurchasingText.text("status"), selection: $draft.status) {
                ForEach(PurchasingSupplierStatus.all, id: \.self) { code in
                    Text(PurchasingText.code("status", code)).tag(code)
                }
            }
        }
    }

    private var address: some View {
        Section {
            PurchasingFieldRow(key: "email", value: $draft.email, keyboard: .emailAddress)
            PurchasingFieldRow(key: "phone", value: $draft.phone, keyboard: .phonePad)
            PurchasingFieldRow(key: "website", value: $draft.website, keyboard: .URL)
            PurchasingFieldRow(key: "address", value: $draft.address)
            PurchasingFieldRow(key: "city", value: $draft.city)
            PurchasingFieldRow(key: "country", value: $draft.country)
        }
    }

    private var terms: some View {
        Section {
            PurchasingFieldRow(key: "currency", value: $draft.currency)
            PurchasingFieldRow(key: "payment_term_days", value: $draft.paymentTermDays, keyboard: .numberPad)
            PurchasingFieldRow(key: "notes", value: $draft.notes)
        }
    }

    private var contact: some View {
        Section(PurchasingText.text("contacts")) {
            PurchasingFieldRow(key: "contact_name", value: $draft.contactName)
            PurchasingFieldRow(key: "phone", value: $draft.contactPhone, keyboard: .phonePad)
            PurchasingFieldRow(key: "email", value: $draft.contactEmail, keyboard: .emailAddress)
        }
    }

    private func save() {
        let service = service
        let draft = draft
        let supplier = supplier
        Task {
            let saved = await writer.run {
                if let supplier {
                    try await service.updateSupplier(id: supplier.id, version: supplier.version, draft: draft)
                } else {
                    try await service.createSupplier(draft)
                }
            }
            if saved { dismiss() }
        }
    }
}

struct SupplierPriceForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft: PurchasingPriceDraft
    @State private var writer = PurchasingWriter()
    let service: any PurchasingService
    let supplierID: String
    let items: PurchasingList<PurchasingItem>

    init(service: any PurchasingService, supplier: PurchasingSupplier, items: PurchasingList<PurchasingItem>) {
        self.service = service
        supplierID = supplier.id
        self.items = items
        var draft = PurchasingPriceDraft()
        draft.currency = supplier.currency
        _draft = State(initialValue: draft)
    }

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: writer.failure)
                Section {
                    Picker(PurchasingText.text("item"), selection: $draft.itemID) {
                        Text("-").tag("")
                        ForEach(items.items) { item in
                            Text(item.name).tag(item.id)
                        }
                    }
                    PurchasingMoreNotice(hasMore: items.hasMore)
                    PurchasingFieldRow(key: "price", value: $draft.price, keyboard: .decimalPad)
                    PurchasingFieldRow(key: "currency", value: $draft.currency)
                    PurchasingFieldRow(key: "min_quantity", value: $draft.minQuantity, keyboard: .decimalPad)
                    PurchasingFieldRow(key: "lead_time_days", value: $draft.leadTimeDays, keyboard: .numberPad)
                    DatePicker(
                        PurchasingText.text("valid_from"), selection: $draft.validFrom, displayedComponents: .date
                    )
                }
            }
            .navigationTitle(PurchasingText.text("add_price"))
            .toolbar {
                PurchasingFormToolbar(canSave: draft.isComplete && !writer.isSaving, cancel: { dismiss() }, save: save)
            }
        }
        .newRetryDraft("supplierprice_create")
    }

    private func save() {
        let service = service
        let supplierID = supplierID
        let draft = draft
        Task {
            if await writer.run({ try await service.addPrice(supplierID: supplierID, draft: draft) }) {
                dismiss()
            }
        }
    }
}

struct SupplierDocumentForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft = PurchasingDocumentDraft()
    @State private var writer = PurchasingWriter()
    let service: any PurchasingService
    let supplierID: String

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: writer.failure)
                Section {
                    Picker(PurchasingText.text("document_kind"), selection: $draft.kind) {
                        ForEach(PurchasingDocumentKind.all, id: \.self) { code in
                            Text(PurchasingText.code("doc", code)).tag(code)
                        }
                    }
                    PurchasingFieldRow(key: "document_title", value: $draft.title)
                    PurchasingFieldRow(key: "document_no", value: $draft.documentNo)
                    Toggle(PurchasingText.text("expires_on"), isOn: $draft.hasExpiry)
                    if draft.hasExpiry {
                        DatePicker(
                            PurchasingText.text("expires_on"), selection: $draft.expiresOn,
                            displayedComponents: .date
                        )
                    }
                }
            }
            .navigationTitle(PurchasingText.text("add_document"))
            .toolbar {
                PurchasingFormToolbar(canSave: draft.isComplete && !writer.isSaving, cancel: { dismiss() }, save: save)
            }
        }
        .newRetryDraft("supplierdocument_create")
    }

    private func save() {
        let service = service
        let supplierID = supplierID
        let draft = draft
        Task {
            if await writer.run({ try await service.addDocument(supplierID: supplierID, draft: draft) }) {
                dismiss()
            }
        }
    }
}
