import SwiftUI

/// A new packaging work order.
struct PackagingOrderFormView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var store: PackagingFormStore
    @State private var draft = PackagingOrderDraft()
    @State private var writer = PurchasingWriter()

    @MainActor
    init(service: any PackagingService) {
        _store = State(initialValue: PackagingFormStore(service: service))
    }

    var body: some View {
        NavigationStack {
            PurchasingStateView(phase: store.phase, retry: reload) { choices in
                Form {
                    PurchasingFailureSection(failure: writer.failure)
                    order(choices)
                    source(choices)
                    materials(choices)
                }
            }
            .navigationTitle(PackagingText.text("new"))
            .toolbar {
                PurchasingFormToolbar(
                    canSave: draft.isComplete && !writer.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
        }
        .task { await store.load() }
        .newRetryDraft("packagingorder_create")
    }

    private func order(_ choices: PackagingChoices) -> some View {
        Section {
            field("code", $draft.code)
            picker("product", $draft.productID, choices.products)
            field("planned_quantity", $draft.plannedQuantity, .numberPad)
            field("planned_volume", $draft.plannedVolume, .decimalPad)
            Toggle(PackagingText.text("has_date"), isOn: $draft.hasDate)
            if draft.hasDate {
                DatePicker(PackagingText.text("planned_on"), selection: $draft.date, displayedComponents: .date)
            }
        }
    }

    private func source(_ choices: PackagingChoices) -> some View {
        Section {
            picker("batch", $draft.batchID, choices.batches)
            picker("vessel", $draft.vesselID, choices.vessels)
            field("notes", $draft.notes)
        }
    }

    private func materials(_ choices: PackagingChoices) -> some View {
        let items = choices.items
        return Section(PackagingText.text("materials")) {
            if let failure = choices.itemsFailure {
                Text(failure == .permission ? PackagingText.text("materials_denied") : failure.message)
                    .accessibilityIdentifier("e77.materials_unavailable")
            }
            ForEach($draft.materials) { $material in
                PackagingMaterialRow(material: $material, items: items)
            }
            .onDelete { draft.materials.remove(atOffsets: $0) }
            Button(PackagingText.text("add_material")) {
                draft.materials.append(PackagingMaterialDraft())
            }
            .disabled(items.isEmpty || draft.materials.count >= 50)
        }
    }

    private func picker(_ key: String, _ value: Binding<String>, _ choices: [PackagingChoice]) -> some View {
        Picker(PackagingText.text(key), selection: value) {
            Text(PackagingText.text("none")).tag("")
            ForEach(choices) { choice in
                Text(choice.name).tag(choice.id)
            }
        }
        .accessibilityIdentifier("e77.field.\(key)")
    }

    private func field(_ key: String, _ value: Binding<String>, _ keyboard: UIKeyboardType = .default) -> some View {
        LabeledContent(PackagingText.text(key)) {
            TextField(PackagingText.text(key), text: value)
                .multilineTextAlignment(.trailing)
                .keyboardType(keyboard)
                .autocorrectionDisabled()
                .accessibilityIdentifier("e77.field.\(key)")
        }
    }

    private func save() {
        let service = store.service
        let value = draft
        Task {
            if await writer.run({ try await service.create(value) }) { dismiss() }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}

private struct PackagingMaterialRow: View {
    @Binding var material: PackagingMaterialDraft
    let items: [PurchasingItem]

    private var units: [String] {
        items.first { $0.id == material.itemID }?.unitCodes ?? []
    }

    var body: some View {
        VStack(alignment: .leading) {
            Picker(PackagingText.text("item"), selection: $material.itemID) {
                Text(PackagingText.text("none")).tag("")
                ForEach(items) { item in
                    Text(item.name).tag(item.id)
                }
            }
            HStack {
                TextField(PackagingText.text("quantity"), text: $material.quantity)
                    .keyboardType(.decimalPad)
                Picker(PackagingText.text("unit"), selection: $material.unit) {
                    ForEach(units, id: \.self) { unit in
                        Text(UiText.unitSymbol(unit)).tag(unit)
                    }
                }
            }
        }
        .onChange(of: material.itemID) { _, id in
            material.unit = items.first { $0.id == id }?.baseUnit ?? ""
        }
    }
}
