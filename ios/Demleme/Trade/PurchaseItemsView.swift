import SwiftUI

/// Purchase item cards on the iPad.
struct PurchaseItemsView: View {
    let service: any TradeCardsService
    let canEdit: Bool
    @State private var store: TradeListStore<PurchaseItem>
    @State private var target: Target?

    private enum Target: Identifiable {
        case new
        case edit(PurchaseItem)

        var id: String {
            switch self {
            case .new: "new"
            case let .edit(record): record.id
            }
        }
    }

    @MainActor
    init(service: any TradeCardsService, canEdit: Bool) {
        self.service = service
        self.canEdit = canEdit
        _store = State(initialValue: TradeListStore { try await service.purchaseItems($0) })
    }

    var body: some View {
        TradeListView(store: store) { item in
            Button {
                store.clearNotice()
                target = .edit(item)
            } label: {
                TradeRow(record: item, detail: detail(item))
            }
            .disabled(!canEdit)
        }
        .navigationTitle(TradeText.items)
        .toolbar {
            if canEdit {
                Button(TradeText.add, systemImage: "plus") {
                    store.clearNotice()
                    target = .new
                }
            }
        }
        .sheet(item: $target) { target in
            switch target {
            case .new: PurchaseItemForm(service: service, store: store, record: nil)
            case let .edit(record): PurchaseItemForm(service: service, store: store, record: record)
            }
        }
    }

    private func detail(_ item: PurchaseItem) -> String {
        let stock = "\(TradeText.minStock): \(UiText.quantity(item.minStock, unitCode: item.baseUnit))"
        return [item.category, stock].compactMap(\.self).joined(separator: " · ")
    }
}

private struct PurchaseItemForm: View {
    let service: any TradeCardsService
    let store: TradeListStore<PurchaseItem>
    let record: PurchaseItem?
    @State private var draft: PurchaseItemDraft

    init(service: any TradeCardsService, store: TradeListStore<PurchaseItem>, record: PurchaseItem?) {
        self.service = service
        self.store = store
        self.record = record
        _draft = State(initialValue: record.map { PurchaseItemDraft($0) } ?? PurchaseItemDraft())
    }

    var body: some View {
        TradeFormSheet(
            title: record == nil ? TradeText.add : TradeText.edit,
            notice: store.notice,
            isWriting: store.isWriting,
            save: save,
            deactivate: deactivation
        ) {
            Section {
                if record == nil {
                    TradeTextField(label: TradeText.code, text: $draft.code)
                } else {
                    LabeledContent(TradeText.code, value: draft.code)
                }
                TradeTextField(label: TradeText.name, text: $draft.name)
                TradeTextField(label: TradeText.category, text: $draft.category)
                TradeTextField(label: TradeText.baseUnit, text: $draft.baseUnit)
                TradeTextField(label: TradeText.minStock, text: $draft.minStock, keyboard: .decimalPad)
                TradeTextField(label: TradeText.notes, text: $draft.notes)
                TradeLinkField(
                    title: TradeText.ingredient, kind: .ingredient, service: service,
                    selection: $draft.ingredientID
                )
                if record?.active == false {
                    Toggle(TradeText.active, isOn: $draft.active)
                }
            }
            TradeUnitSection(draft: $draft)
        }
    }

    private var deactivation: (@MainActor () async -> Bool)? {
        guard let record, record.active else { return nil }
        return { await store.write { try await service.deactivatePurchaseItem(record) } }
    }

    private func save() async throws -> Bool {
        if let record {
            let patch = try draft.patch(of: record)
            return await store.write { try await service.updatePurchaseItem(record, patch: patch) }
        }
        let new = try draft.newRecord()
        return await store.write { try await service.createPurchaseItem(new) }
    }
}
