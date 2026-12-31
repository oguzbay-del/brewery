import SwiftUI

/// One work order with its material and its steps.
struct PackagingOrderDetailView: View {
    @State private var store: PackagingDetailStore
    @State private var step: PackagingOrderAction?
    let canEdit: Bool

    @MainActor
    init(service: any PackagingService, orderID: String, canEdit: Bool) {
        _store = State(initialValue: PackagingDetailStore(service: service, orderID: orderID))
        self.canEdit = canEdit
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { order in
            List {
                header(order)
                materials(order)
                steps(order)
            }
            .navigationTitle(order.code)
            .sheet(item: $step, onDismiss: reload) { action in
                PackagingStepForm(service: store.service, order: order, action: action)
            }
        }
        .task { await store.load() }
    }

    private func header(_ order: PackagingOrder) -> some View {
        Section {
            LabeledContent(PackagingText.text("product"), value: order.productName)
            LabeledContent(PackagingText.text("status"), value: PackagingText.code("status", order.status))
            LabeledContent(PackagingText.text("planned_quantity"), value: String(order.plannedQuantity))
            row("planned_volume", order.plannedVolumeL.map { PurchasingFormat.number($0) })
            row("planned_on", order.plannedOn.map { PurchasingFormat.day($0) })
            row("actual_quantity", order.actualQuantity.map { String($0) })
            row("actual_volume", order.actualVolumeL.map { PurchasingFormat.number($0) })
            row("loss", order.lossL.map { PurchasingFormat.number($0) })
            row("notes", order.notes)
        }
    }

    @ViewBuilder
    private func row(_ key: String, _ value: String?) -> some View {
        if let value, !value.isEmpty {
            LabeledContent(PackagingText.text(key), value: value)
        }
    }

    @ViewBuilder
    private func materials(_ order: PackagingOrder) -> some View {
        if !order.materials.isEmpty {
            Section(PackagingText.text("materials")) {
                ForEach(order.materials) { material in
                    LabeledContent(material.itemName, value: amount(material))
                }
            }
        }
    }

    private func amount(_ material: PackagingOrderMaterial) -> String {
        let shown = material.consumedQuantity ?? material.quantity
        return "\(PurchasingFormat.number(shown)) \(UiText.unitSymbol(material.unit))"
    }

    @ViewBuilder
    private func steps(_ order: PackagingOrder) -> some View {
        if canEdit && !order.actions.isEmpty {
            Section {
                ForEach(order.actions) { action in
                    Button(PackagingText.code("step", action.rawValue), role: action == .cancel ? .destructive : nil) {
                        step = action
                    }
                    .accessibilityIdentifier("e77.step.\(action.rawValue)")
                }
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}

/// Confirms one step of a work order. `complete` asks for the real quantities.
struct PackagingStepForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var store: PackagingStepStore

    @MainActor
    init(service: any PackagingService, order: PackagingOrder, action: PackagingOrderAction) {
        _store = State(initialValue: PackagingStepStore(service: service, order: order, action: action))
    }

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: store.failure)
                Section("\(store.order.code) · \(store.order.productName)") {
                    if store.action == .complete {
                        field("actual_quantity", $store.completion.quantity, .numberPad)
                        field("actual_volume", $store.completion.volume, .decimalPad)
                        field("loss", $store.completion.loss, .decimalPad)
                    }
                }
                if store.action == .complete && !store.order.materials.isEmpty {
                    used
                }
            }
            .navigationTitle(PackagingText.code("step", store.action.rawValue))
            .toolbar {
                PurchasingFormToolbar(canSave: store.canSave, cancel: { dismiss() }, save: save)
            }
        }
    }

    private var used: some View {
        Section(PackagingText.text("used_materials")) {
            ForEach(store.order.materials) { material in
                LabeledContent("\(material.itemName) (\(UiText.unitSymbol(material.unit)))") {
                    TextField(material.itemName, text: usedValue(material.purchaseItemId))
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.decimalPad)
                }
            }
        }
    }

    private func usedValue(_ item: String) -> Binding<String> {
        Binding {
            store.completion.used[item] ?? ""
        } set: {
            store.completion.used[item] = $0
        }
    }

    private func field(_ key: String, _ value: Binding<String>, _ keyboard: UIKeyboardType) -> some View {
        LabeledContent(PackagingText.text(key)) {
            TextField(PackagingText.text(key), text: value)
                .multilineTextAlignment(.trailing)
                .keyboardType(keyboard)
                .accessibilityIdentifier("e77.field.\(key)")
        }
    }

    private func save() {
        Task {
            if await store.submit() { dismiss() }
        }
    }
}
