import SwiftUI

private enum SupplierSheet: String, Identifiable {
    case edit
    case price
    case document

    var id: String { rawValue }
}

struct SupplierDetailView: View {
    @State private var store: SupplierDetailStore
    @State private var sheet: SupplierSheet?
    let canEdit: Bool

    @MainActor
    init(service: any PurchasingService, supplierID: String, canEdit: Bool) {
        _store = State(initialValue: SupplierDetailStore(service: service, supplierID: supplierID))
        self.canEdit = canEdit
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { record in
            List {
                information(record.supplier)
                contacts(record.supplier)
                prices(record)
                documents(record)
            }
            .navigationTitle(record.supplier.displayName)
            .toolbar {
                if canEdit {
                    Button(PurchasingText.text("edit")) { sheet = .edit }
                        .accessibilityIdentifier("e73.edit")
                }
            }
            .sheet(item: $sheet, onDismiss: reload) { item in
                form(item, record: record)
            }
        }
        .task { await store.load() }
    }

    @ViewBuilder
    private func form(_ item: SupplierSheet, record: SupplierRecord) -> some View {
        switch item {
        case .edit:
            SupplierFormView(service: store.service, supplier: record.supplier)
        case .price:
            SupplierPriceForm(service: store.service, supplier: record.supplier, items: record.items)
        case .document:
            SupplierDocumentForm(service: store.service, supplierID: record.supplier.id)
        }
    }

    private func information(_ supplier: PurchasingSupplier) -> some View {
        Section {
            PurchasingRow(key: "code", value: supplier.code)
            PurchasingRow(key: "legal_name", value: supplier.legalName)
            PurchasingRow(key: "status", value: PurchasingText.code("status", supplier.status))
            PurchasingRow(key: "tax_number", value: supplier.taxNumber)
            PurchasingRow(key: "tax_office", value: supplier.taxOffice)
            PurchasingRow(key: "email", value: supplier.email)
            PurchasingRow(key: "phone", value: supplier.phone)
            PurchasingRow(key: "website", value: supplier.website)
            PurchasingRow(key: "address", value: supplier.address)
            PurchasingRow(key: "city", value: supplier.city)
            PurchasingRow(key: "country", value: supplier.country)
            PurchasingRow(key: "currency", value: supplier.currency)
            PurchasingRow(key: "payment_term_days", value: String(supplier.paymentTermDays))
            PurchasingRow(key: "notes", value: supplier.notes)
        }
    }

    @ViewBuilder
    private func contacts(_ supplier: PurchasingSupplier) -> some View {
        if !supplier.contacts.isEmpty {
            Section(PurchasingText.text("contacts")) {
                ForEach(Array(supplier.contacts.enumerated()), id: \.offset) { _, contact in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(contact.fullName)
                        Text([contact.title, contact.phone, contact.email].compactMap { $0 }.joined(separator: " · "))
                            .font(.subheadline)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                }
            }
        }
    }

    private func prices(_ record: SupplierRecord) -> some View {
        Section(PurchasingText.text("prices")) {
            PurchasingLoadFailureRows(failure: record.pricesFailure, retry: reload)
            PurchasingLoadFailureRows(failure: record.itemsFailure, retry: reload)
            ForEach(record.prices.items) { price in
                LabeledContent(record.itemName(price.itemId)) {
                    VStack(alignment: .trailing) {
                        Text(PurchasingFormat.money(price.price, price.currency))
                        Text(PurchasingFormat.day(price.validFrom))
                            .font(.footnote)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                }
            }
            PurchasingMoreNotice(hasMore: record.prices.hasMore)
            if canEdit && !record.items.items.isEmpty {
                Button(PurchasingText.text("add_price")) { sheet = .price }
            }
        }
    }

    private func documents(_ record: SupplierRecord) -> some View {
        Section(PurchasingText.text("documents")) {
            PurchasingLoadFailureRows(failure: record.documentsFailure, retry: reload)
            ForEach(record.documents) { document in
                LabeledContent(document.title) {
                    VStack(alignment: .trailing) {
                        Text(PurchasingText.code("doc", document.kind))
                        if let expires = document.expiresOn {
                            Text("\(PurchasingText.text("expires_on")): \(PurchasingFormat.day(expires))")
                                .font(.footnote)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                    }
                }
            }
            if canEdit {
                Button(PurchasingText.text("add_document")) { sheet = .document }
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}
