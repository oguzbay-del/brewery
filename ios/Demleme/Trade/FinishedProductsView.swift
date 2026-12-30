import SwiftUI

/// Finished product cards. The iPad edits them; the iPhone passes `canEdit: false` (#2283).
struct FinishedProductsView: View {
    let service: any TradeMasterService
    let canEdit: Bool
    @State private var store: TradeListStore<FinishedProduct>
    @State private var target: FinishedProduct?

    init(service: any TradeMasterService, canEdit: Bool) {
        self.service = service
        self.canEdit = canEdit
        _store = State(initialValue: TradeListStore { try await service.finishedProducts($0) })
    }

    var body: some View {
        TradeListView(store: store) { product in
            if canEdit {
                Button {
                    store.clearNotice()
                    target = product
                } label: {
                    TradeRow(record: product, detail: product.barcode)
                }
            } else {
                NavigationLink {
                    FinishedProductDetail(product: product)
                } label: {
                    TradeRow(record: product, detail: product.barcode)
                }
            }
        }
        .navigationTitle(TradeText.products)
        .sheet(item: $target) { product in
            FinishedProductForm(service: service, store: store, record: product)
        }
    }
}

private struct FinishedProductDetail: View {
    let product: FinishedProduct

    var body: some View {
        List {
            LabeledContent(TradeText.code, value: product.code)
            if let days = product.shelfLifeDays {
                LabeledContent(TradeText.shelfLife, value: String(days))
            }
            if let barcode = product.barcode {
                LabeledContent(TradeText.barcode, value: barcode)
            }
            if let amount = product.depositAmount {
                LabeledContent(
                    TradeText.deposit,
                    value: [UiText.number(amount), product.depositCurrency].compactMap(\.self).joined(separator: " ")
                )
            }
            if let notes = product.notes {
                LabeledContent(TradeText.notes, value: notes)
            }
        }
        .navigationTitle(product.name)
    }
}

private struct FinishedProductForm: View {
    let service: any TradeMasterService
    let store: TradeListStore<FinishedProduct>
    let record: FinishedProduct
    @State private var draft: FinishedProductDraft

    init(service: any TradeMasterService, store: TradeListStore<FinishedProduct>, record: FinishedProduct) {
        self.service = service
        self.store = store
        self.record = record
        _draft = State(initialValue: FinishedProductDraft(record))
    }

    var body: some View {
        TradeFormSheet(
            title: TradeText.edit,
            notice: store.notice,
            isWriting: store.isWriting,
            save: save,
            deactivate: deactivation
        ) {
            Section {
                LabeledContent(TradeText.code, value: record.code)
                TradeTextField(label: TradeText.name, text: $draft.name)
                TradeTextField(label: TradeText.shelfLife, text: $draft.shelfLife, keyboard: .numberPad)
                TradeTextField(label: TradeText.barcode, text: $draft.barcode)
                TradeTextField(label: TradeText.deposit, text: $draft.deposit, keyboard: .decimalPad)
                TradeTextField(label: TradeText.currency, text: $draft.currency)
                TradeTextField(label: TradeText.notes, text: $draft.notes)
                if !record.active {
                    Toggle(TradeText.active, isOn: $draft.active)
                }
            }
        }
    }

    private var deactivation: (@MainActor () async -> Bool)? {
        guard record.active else { return nil }
        return { await store.write { try await service.deactivateFinishedProduct(record) } }
    }

    private func save() async throws -> Bool {
        let patch = try draft.patch(of: record)
        return await store.write { try await service.updateFinishedProduct(record, patch: patch) }
    }
}
