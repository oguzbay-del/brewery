import SwiftUI

/// Warehouses on the iPad.
struct WarehousesView: View {
    let service: any TradeMasterService
    let canEdit: Bool
    @State private var store: TradeListStore<Warehouse>
    @State private var target: Target?

    private enum Target: Identifiable {
        case new
        case edit(Warehouse)

        var id: String {
            switch self {
            case .new: "new"
            case let .edit(record): record.id
            }
        }
    }

    @MainActor
    init(service: any TradeMasterService, canEdit: Bool) {
        self.service = service
        self.canEdit = canEdit
        _store = State(initialValue: TradeListStore { try await service.warehouses($0) })
    }

    var body: some View {
        TradeListView(store: store) { warehouse in
            Button {
                store.clearNotice()
                target = .edit(warehouse)
            } label: {
                TradeRow(record: warehouse, detail: detail(warehouse))
            }
            .disabled(!canEdit)
        }
        .navigationTitle(TradeText.warehouses)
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
            case .new: WarehouseForm(service: service, store: store, record: nil)
            case let .edit(record): WarehouseForm(service: service, store: store, record: record)
            }
        }
    }

    private func detail(_ warehouse: Warehouse) -> String? {
        let parts = [warehouse.isDefault ? TradeText.isDefault : nil, warehouse.address].compactMap(\.self)
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

private struct WarehouseForm: View {
    let service: any TradeMasterService
    let store: TradeListStore<Warehouse>
    let record: Warehouse?
    @State private var draft: WarehouseDraft

    init(service: any TradeMasterService, store: TradeListStore<Warehouse>, record: Warehouse?) {
        self.service = service
        self.store = store
        self.record = record
        _draft = State(initialValue: record.map { WarehouseDraft($0) } ?? WarehouseDraft())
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
                TradeTextField(label: TradeText.address, text: $draft.address)
                TradeTextField(label: TradeText.notes, text: $draft.notes)
                Toggle(TradeText.isDefault, isOn: $draft.isDefault)
                if record?.active == false {
                    Toggle(TradeText.active, isOn: $draft.active)
                }
            }
        }
    }

    private var deactivation: (@MainActor () async -> Bool)? {
        guard let record, record.active else { return nil }
        return { await store.write { try await service.deactivateWarehouse(record) } }
    }

    private func save() async throws -> Bool {
        if let record {
            let patch = try draft.patch(of: record)
            return await store.write { try await service.updateWarehouse(record, patch: patch) }
        }
        let new = try draft.newRecord()
        return await store.write { try await service.createWarehouse(new) }
    }
}
