import SwiftUI

/// New purchase order, or a change of a draft.
struct PurchaseOrderFormView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var store: PurchaseOrderFormStore
    @State private var draft: PurchasingOrderDraft
    @State private var writer = PurchasingWriter()
    let order: PurchasingOrder?

    @MainActor
    init(service: any PurchasingService, order: PurchasingOrder?) {
        _store = State(initialValue: PurchaseOrderFormStore(service: service))
        _draft = State(initialValue: order.map { PurchasingOrderDraft($0) } ?? PurchasingOrderDraft())
        self.order = order
    }

    var body: some View {
        NavigationStack {
            PurchasingStateView(phase: store.phase, retry: reload) { choices in
                form(choices)
            }
            .navigationTitle(PurchasingText.text(order == nil ? "new_order" : "edit"))
            .toolbar {
                PurchasingFormToolbar(canSave: draft.isComplete && !writer.isSaving, cancel: { dismiss() }, save: save)
            }
        }
        .task { await store.load() }
        .newRetryDraft("purchaseorder_create")
    }

    private func form(_ choices: PurchaseOrderChoices) -> some View {
        Form {
            PurchasingFailureSection(failure: writer.failure)
            header(choices)
            ForEach($draft.lines) { $line in
                PurchaseOrderLineSection(line: $line, items: choices.items, canRemove: draft.lines.count > 1) {
                    draft.lines.removeAll { $0.id == line.id }
                }
            }
            Section {
                Button(PurchasingText.text("add_line")) { draft.lines.append(PurchasingLineDraft()) }
            }
            terms
        }
    }

    private func header(_ choices: PurchaseOrderChoices) -> some View {
        Section {
            PurchasingLoadFailureRows(failure: choices.loadFailure, retry: reload)
            PurchasingMoreNotice(hasMore: choices.hasMore)
            Picker(PurchasingText.text("supplier"), selection: supplierBinding(choices)) {
                Text("-").tag("")
                ForEach(choices.suppliers) { supplier in
                    Text(supplier.displayName).tag(supplier.id)
                }
            }
            Picker(PurchasingText.text("warehouse"), selection: $draft.warehouseID) {
                Text("-").tag("")
                ForEach(choices.warehouses) { warehouse in
                    Text(warehouse.name).tag(warehouse.id)
                }
            }
            PurchasingFieldRow(key: "currency", value: $draft.currency)
            PurchasingFieldRow(key: "exchange_rate", value: $draft.exchangeRate, keyboard: .decimalPad)
            Toggle(PurchasingText.text("expected_date"), isOn: $draft.hasExpectedDate)
            if draft.hasExpectedDate {
                DatePicker(
                    PurchasingText.text("expected_date"), selection: $draft.expectedDate, displayedComponents: .date
                )
            }
        }
    }

    /// A new supplier gives its currency to the order.
    private func supplierBinding(_ choices: PurchaseOrderChoices) -> Binding<String> {
        Binding(
            get: { draft.supplierID },
            set: { id in
                draft.supplierID = id
                if let supplier = choices.suppliers.first(where: { $0.id == id }) {
                    draft.currency = supplier.currency
                }
            }
        )
    }

    private var terms: some View {
        Section {
            PurchasingFieldRow(key: "payment_terms", value: $draft.paymentTerms)
            PurchasingFieldRow(key: "delivery_terms", value: $draft.deliveryTerms)
            PurchasingFieldRow(key: "notes", value: $draft.notes)
        }
    }

    private func reload() {
        Task { await store.load() }
    }

    private func save() {
        let service = store.service
        let draft = draft
        let order = order
        Task {
            let saved = await writer.run {
                if let order {
                    try await service.updateOrder(id: order.id, version: order.version, draft: draft)
                } else {
                    try await service.createOrder(draft)
                }
            }
            if saved { dismiss() }
        }
    }
}

struct PurchaseOrderLineSection: View {
    @Binding var line: PurchasingLineDraft
    let items: [PurchasingItem]
    let canRemove: Bool
    let remove: () -> Void

    private var units: [String] {
        items.first { $0.id == line.itemID }?.unitCodes ?? []
    }

    var body: some View {
        Section {
            Picker(PurchasingText.text("item"), selection: itemBinding) {
                Text("-").tag("")
                ForEach(items) { item in
                    Text(item.name).tag(item.id)
                }
            }
            PurchasingFieldRow(key: "description", value: $line.description)
            PurchasingFieldRow(key: "quantity", value: $line.quantity, keyboard: .decimalPad)
            unitRow
            PurchasingFieldRow(key: "unit_price", value: $line.unitPrice, keyboard: .decimalPad)
            PurchasingFieldRow(key: "discount_pct", value: $line.discount, keyboard: .decimalPad)
            PurchasingFieldRow(key: "tax_rate", value: $line.taxRate, keyboard: .decimalPad)
            if canRemove {
                Button(PurchasingText.text("remove_line"), role: .destructive, action: remove)
            }
        }
    }

    @ViewBuilder
    private var unitRow: some View {
        if units.isEmpty {
            PurchasingFieldRow(key: "unit", value: $line.unit)
        } else {
            Picker(PurchasingText.text("unit"), selection: $line.unit) {
                ForEach(units, id: \.self) { code in
                    Text(UiText.unitSymbol(code)).tag(code)
                }
            }
        }
    }

    private var itemBinding: Binding<String> {
        Binding(
            get: { line.itemID },
            set: { id in
                line.itemID = id
                if let item = items.first(where: { $0.id == id }) {
                    line.unit = item.defaultUnit
                }
            }
        )
    }
}
