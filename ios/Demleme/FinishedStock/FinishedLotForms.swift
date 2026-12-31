import SwiftUI

private struct FinishedWarehousePicker: View {
    @Binding var selection: String
    let warehouses: [String: String]

    var body: some View {
        Picker(FinishedStockText.warehouse, selection: $selection) {
            Text(FinishedStockText.noWarehouse).tag("")
            ForEach(warehouses.sorted { $0.value < $1.value }, id: \.key) { entry in
                Text(entry.value).tag(entry.key)
            }
            // The list has active warehouses only: the current one of a lot must stay.
            if !selection.isEmpty && warehouses[selection] == nil {
                Text(selection).tag(selection)
            }
        }
    }
}

/// A new lot from one packaging line. No `newRetryDraft`: an equal create keeps its key until a
/// success or a final refusal, also from a form that is opened again.
struct FinishedLotCreateForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft = FinishedLotCreateDraft()
    let store: FinishedStockStore

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Callout(tone: .error, title: notice)
                }
                Section {
                    TradeTextField(label: FinishedStockText.packagingLine, text: $draft.lineID)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                    Picker(FinishedStockText.product, selection: $draft.productID) {
                        Text(FinishedStockText.choose).tag("")
                        ForEach(store.products ?? []) { product in
                            Text(product.name).tag(product.id)
                        }
                    }
                    FinishedWarehousePicker(selection: $draft.warehouseID, warehouses: store.warehouses)
                } footer: {
                    Text(FinishedStockText.createHint)
                }
                Section {
                    Toggle(FinishedStockText.hasExpiry, isOn: $draft.hasExpiry)
                    if draft.hasExpiry {
                        DatePicker(
                            FinishedStockText.expiresOn, selection: $draft.expiresOn,
                            displayedComponents: .date
                        )
                    }
                    TradeTextField(label: FinishedStockText.notes, text: $draft.notes)
                }
            }
            .navigationTitle(FinishedStockText.create)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                PurchasingFormToolbar(
                    canSave: draft.isComplete && !store.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
            .task { await store.loadChoices() }
        }
    }

    private func save() {
        Task {
            if await store.create(draft) { dismiss() }
        }
    }
}

/// A correction of the warehouse, the best-before date and the notes.
struct FinishedLotEditForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var editor: FinishedLotEditor
    let store: FinishedLotStore
    let warehouses: [String: String]

    init(store: FinishedLotStore, record: FinishedLotRecord) {
        self.store = store
        warehouses = record.warehouses
        _editor = State(initialValue: FinishedLotEditor(lot: record.detail.lot))
    }

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Callout(tone: .error, title: notice)
                }
                FinishedWarehousePicker(selection: $editor.fields.warehouseID, warehouses: warehouses)
                Toggle(FinishedStockText.hasExpiry, isOn: hasExpiry)
                if !editor.fields.expiresOn.isEmpty {
                    DatePicker(FinishedStockText.expiresOn, selection: expiryDate, displayedComponents: .date)
                }
                TradeTextField(label: FinishedStockText.notes, text: $editor.fields.notes)
            }
            .navigationTitle(FinishedStockText.edit)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                PurchasingFormToolbar(
                    canSave: editor.hasChanges && !store.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
        }
    }

    private var hasExpiry: Binding<Bool> {
        Binding(
            get: { !editor.fields.expiresOn.isEmpty },
            set: { editor.fields.expiresOn = $0 ? PurchasingFormat.string(from: Date()) : "" }
        )
    }

    private var expiryDate: Binding<Date> {
        Binding(
            get: { PurchasingFormat.date(from: editor.fields.expiresOn) ?? Date() },
            set: { editor.fields.expiresOn = PurchasingFormat.string(from: $0) }
        )
    }

    /// After a refusal the store has read the lot again, for example after a `412`.
    private func save() {
        Task {
            if await store.update(editor) {
                dismiss()
            } else if case let .loaded(record) = store.phase {
                editor.rebase(onto: record.detail.lot)
            }
        }
    }
}
