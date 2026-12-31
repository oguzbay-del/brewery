import SwiftUI

/// Finished product cards. The iPad edits them; the iPhone passes `canEdit: false` (#2283).
struct FinishedProductsView: View {
    let service: any TradeCardsService
    let canEdit: Bool
    @State private var store: TradeListStore<FinishedProduct>
    @State private var target: FinishedProduct?
    @State private var showsNew = false

    @MainActor
    init(service: any TradeCardsService, canEdit: Bool) {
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
        .toolbar {
            if canEdit {
                Button(TradeText.add, systemImage: "plus") {
                    store.clearNotice()
                    showsNew = true
                }
            }
        }
        .sheet(isPresented: $showsNew) {
            NewFinishedProductForm(service: service, store: store)
        }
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
    let service: any TradeCardsService
    let store: TradeListStore<FinishedProduct>
    let record: FinishedProduct
    @State private var draft: FinishedProductDraft

    init(service: any TradeCardsService, store: TradeListStore<FinishedProduct>, record: FinishedProduct) {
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
                FinishedProductFields(service: service, draft: $draft)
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

/// The fields that a new and a stored finished product card share.
private struct FinishedProductFields: View {
    let service: any TradeCardsService
    @Binding var draft: FinishedProductDraft

    var body: some View {
        TradeTextField(label: TradeText.name, text: $draft.name)
        TradeTextField(label: TradeText.shelfLife, text: $draft.shelfLife, keyboard: .numberPad)
        TradeTextField(label: TradeText.barcode, text: $draft.barcode)
        TradeTextField(label: TradeText.deposit, text: $draft.deposit, keyboard: .decimalPad)
        TradeTextField(label: TradeText.currency, text: $draft.currency)
        TradeTextField(label: TradeText.notes, text: $draft.notes)
        TradeLinkField(title: TradeText.recipe, kind: .recipe, service: service, selection: $draft.recipeID)
    }
}

private struct NewFinishedProductForm: View {
    let service: any TradeCardsService
    let store: TradeListStore<FinishedProduct>
    @State private var draft = FinishedProductDraft()
    @State private var code = ""
    @State private var packageTypeID = ""
    @State private var packageTypes: [TradePackageType] = []
    @State private var loadFailure: PurchasingFailure?

    init(service: any TradeCardsService, store: TradeListStore<FinishedProduct>) {
        self.service = service
        self.store = store
    }

    var body: some View {
        TradeFormSheet(
            title: TradeText.add,
            notice: store.notice ?? loadFailure?.message,
            isWriting: store.isWriting,
            save: save
        ) {
            Section {
                TradeTextField(label: TradeText.code, text: $code)
                Picker(TradeText.packageType, selection: $packageTypeID) {
                    Text(TradeText.choose).tag("")
                    ForEach(packageTypes) { type in
                        Text(type.name).tag(type.id)
                    }
                }
                FinishedProductFields(service: service, draft: $draft)
            }
        }
        .task {
            do {
                packageTypes = try await service.packageTypes()
            } catch {
                loadFailure = PurchasingFailure(error)
            }
        }
    }

    private func save() async throws -> Bool {
        let new = try draft.newRecord(code: code, packageTypeID: packageTypeID)
        return await store.write { try await service.createFinishedProduct(new) }
    }
}
