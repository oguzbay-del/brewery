import SwiftUI

/// The goods receipt of one order, with a confirmation before the booking.
struct ReceiptFormView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var store: ReceiptFormStore
    @State private var confirms = false
    private let order: ExpectedOrder
    private let warehouses: PurchasingList<PurchasingWarehouse>

    @MainActor
    init(service: any GoodsReceiptService, order: ExpectedOrder, warehouses: PurchasingList<PurchasingWarehouse>) {
        _store = State(initialValue: ReceiptFormStore(service: service, order: order))
        self.order = order
        self.warehouses = warehouses
    }

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Callout(tone: .error, title: notice)
                }
                ForEach($store.draft.lines) { $line in
                    lineSection($line)
                }
                Section {
                    if !warehouses.items.isEmpty {
                        Picker(ReceivingText.warehouse, selection: $store.draft.warehouseID) {
                            Text(ReceivingText.orderWarehouse).tag("")
                            ForEach(warehouses.items) { warehouse in
                                Text(warehouse.name).tag(warehouse.id)
                            }
                        }
                    }
                    PurchasingMoreNotice(hasMore: warehouses.hasMore)
                    TradeTextField(label: ReceivingText.notes, text: $store.draft.notes)
                }
            }
            .navigationTitle(ReceivingText.receive)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                PurchasingFormToolbar(
                    canSave: !store.isSaving,
                    cancel: { dismiss() },
                    save: { confirms = store.check() }
                )
            }
            .confirmationDialog(ReceivingText.confirm, isPresented: $confirms, titleVisibility: .visible) {
                Button(ReceivingText.book, action: book)
                Button(ReceivingText.cancel, role: .cancel) {}
            }
        }
    }

    private func lineSection(_ line: Binding<ReceiptLineDraft>) -> some View {
        let source = line.wrappedValue.line
        return Section(source.description) {
            LabeledContent(ReceivingText.ordered, value: ReceivingText.amount(source.quantity, source.unit))
            LabeledContent(
                ReceivingText.received, value: ReceivingText.amount(source.receivedQuantity, source.unit)
            )
            TradeTextField(label: ReceivingText.quantity, text: line.quantity, keyboard: .decimalPad)
            TradeTextField(label: ReceivingText.lotCode, text: line.lotCode)
            Toggle(ReceivingText.hasExpiry, isOn: line.hasExpiry)
            if line.wrappedValue.hasExpiry {
                DatePicker(ReceivingText.expiresOn, selection: line.expiresOn, displayedComponents: .date)
            }
        }
    }

    private func book() {
        Task {
            if await store.submit() { dismiss() }
        }
    }
}

/// Takes back a part of a receipt line, with a reason. No `newRetryDraft`: an equal reversal
/// keeps its key until a success or a final refusal, also from a form that is opened again.
struct ReversalFormView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var store: ReversalFormStore
    private let line: GoodsReceiptLine
    private let name: String

    @MainActor
    init(service: any GoodsReceiptService, receiptID: String, line: GoodsReceiptLine, name: String) {
        _store = State(
            initialValue: ReversalFormStore(service: service, receiptID: receiptID, lineID: line.id)
        )
        self.line = line
        self.name = name
    }

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Callout(tone: .error, title: notice)
                }
                Section(name) {
                    LabeledContent(ReceivingText.received, value: ReceivingText.amount(line.quantity, line.unit))
                    LabeledContent(
                        ReceivingText.reversed, value: ReceivingText.amount(line.reversedQuantity, line.unit)
                    )
                    TradeTextField(label: ReceivingText.quantity, text: $store.draft.quantity, keyboard: .decimalPad)
                    TradeTextField(label: ReceivingText.reason, text: $store.draft.reason)
                }
            }
            .navigationTitle(ReceivingText.reverse)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                PurchasingFormToolbar(
                    canSave: !store.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
        }
    }

    private func save() {
        Task {
            if await store.submit() { dismiss() }
        }
    }
}
