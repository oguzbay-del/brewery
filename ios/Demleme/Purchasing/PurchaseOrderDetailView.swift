import SwiftUI

private enum OrderSheet: Identifiable {
    case edit
    case step(PurchasingOrderAction)
    case reject

    var id: String {
        switch self {
        case .edit: "edit"
        case let .step(action): action.rawValue
        case .reject: "reject"
        }
    }
}

/// One purchase order. `canEdit` gives the buyer steps; the approval buttons show on every
/// device (approval box). The server checks every step and permission.
struct PurchaseOrderDetailView: View {
    @State private var store: PurchaseOrderDetailStore
    @State private var sheet: OrderSheet?
    @State private var writer = PurchasingWriter()
    let canEdit: Bool

    @MainActor
    init(service: any PurchasingService, orderID: String, canEdit: Bool) {
        _store = State(initialValue: PurchaseOrderDetailStore(service: service, orderID: orderID))
        self.canEdit = canEdit
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { order in
            List {
                PurchasingFailureSection(failure: writer.failure)
                header(order)
                lines(order)
                totals(order)
                decision(order)
                steps(order)
            }
            .navigationTitle(order.orderNumber)
            .toolbar {
                if canEdit && (order.status == "draft" || order.status == "rejected") {
                    Button(PurchasingText.text("edit")) { sheet = .edit }
                        .accessibilityIdentifier("e75.edit")
                }
            }
            .sheet(item: $sheet, onDismiss: reload) { item in
                form(item, order: order)
            }
        }
        .task { await store.load() }
    }

    @ViewBuilder
    private func form(_ item: OrderSheet, order: PurchasingOrder) -> some View {
        switch item {
        case .edit:
            PurchaseOrderFormView(service: store.service, order: order)
        case let .step(action):
            PurchaseOrderStepForm(service: store.service, order: order, action: action)
        case .reject:
            PurchaseOrderStepForm(service: store.service, order: order, action: nil)
        }
    }

    private func header(_ order: PurchasingOrder) -> some View {
        Section {
            PurchasingRow(key: "supplier", value: order.supplierName)
            PurchasingRow(key: "status", value: PurchasingText.code("order", order.status))
            PurchasingRow(key: "order_date", value: PurchasingFormat.day(order.orderDate))
            PurchasingRow(key: "expected_date", value: order.expectedDate.map { PurchasingFormat.day($0) })
            PurchasingRow(key: "confirmed_date", value: order.confirmedDate.map { PurchasingFormat.day($0) })
            PurchasingRow(key: "payment_terms", value: order.paymentTerms)
            PurchasingRow(key: "delivery_terms", value: order.deliveryTerms)
            PurchasingRow(key: "notes", value: order.notes)
            PurchasingRow(key: "rejection_reason", value: order.rejectionReason)
        }
    }

    private func lines(_ order: PurchasingOrder) -> some View {
        Section(PurchasingText.text("lines")) {
            ForEach(order.lines) { line in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(line.description)
                    Text(amountText(line, order.currency))
                        .font(.subheadline)
                    if line.receivedQuantity > 0 {
                        Text("\(PurchasingText.text("received")): \(PurchasingFormat.number(line.receivedQuantity))")
                            .font(.footnote)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                }
            }
        }
    }

    private func amountText(_ line: PurchasingOrderLine, _ currency: String) -> String {
        let quantity = "\(PurchasingFormat.number(line.quantity)) \(UiText.unitSymbol(line.unit))"
        let price = PurchasingFormat.money(line.unitPrice, currency)
        let total = PurchasingFormat.money(line.lineTotal, currency)
        return "\(quantity) × \(price) = \(total)"
    }

    private func totals(_ order: PurchasingOrder) -> some View {
        Section {
            PurchasingRow(key: "subtotal", value: PurchasingFormat.money(order.subtotal, order.currency))
            PurchasingRow(key: "tax_total", value: PurchasingFormat.money(order.taxTotal, order.currency))
            PurchasingRow(key: "total", value: PurchasingFormat.money(order.totalAmount, order.currency))
        }
    }

    @ViewBuilder
    private func decision(_ order: PurchasingOrder) -> some View {
        if order.status == "pending_approval" {
            Section {
                Button(PurchasingText.text("approve")) { approve(order) }
                    .disabled(writer.isSaving)
                    .accessibilityIdentifier("e75.approve")
                Button(PurchasingText.text("reject"), role: .destructive) { sheet = .reject }
                    .accessibilityIdentifier("e75.reject")
            }
        }
    }

    @ViewBuilder
    private func steps(_ order: PurchasingOrder) -> some View {
        let actions = PurchasingOrderStatus.actions(for: order.status)
        if canEdit && !actions.isEmpty {
            Section {
                ForEach(actions) { action in
                    Button(PurchasingText.code("step", action.rawValue), role: action == .cancel ? .destructive : nil) {
                        sheet = .step(action)
                    }
                    .accessibilityIdentifier("e75.step.\(action.rawValue)")
                }
            }
        }
    }

    private func approve(_ order: PurchasingOrder) {
        let service = store.service
        Task {
            if await writer.run({
                try await service.decide(id: order.id, version: order.version, approve: true, reason: nil)
            }) {
                await store.load()
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}

/// Confirms one step of an order, with its reason or date. `action` `nil` rejects the order.
struct PurchaseOrderStepForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var date = Date()
    @State private var writer = PurchasingWriter()
    let service: any PurchasingService
    let order: PurchasingOrder
    let action: PurchasingOrderAction?

    private var needsReason: Bool { action?.needsReason ?? true }

    private var title: String {
        guard let action else { return PurchasingText.text("reject") }
        return PurchasingText.code("step", action.rawValue)
    }

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: writer.failure)
                Section("\(order.orderNumber) · \(order.supplierName)") {
                    if needsReason {
                        PurchasingFieldRow(key: "reason", value: $reason)
                    }
                    if action?.needsDate == true {
                        DatePicker(
                            PurchasingText.text("confirmed_date"), selection: $date, displayedComponents: .date
                        )
                    }
                }
            }
            .navigationTitle(title)
            .toolbar {
                PurchasingFormToolbar(
                    canSave: (!needsReason || reason.nonEmpty != nil) && !writer.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
        }
        .newRetryDraft("purchaseorder_status", "purchaseorder_decide")
    }

    private func save() {
        let service = service
        let order = order
        let action = action
        let why = reason.nonEmpty
        let confirmed = action?.needsDate == true ? date : nil
        Task {
            let saved = await writer.run {
                if let action {
                    try await service.step(
                        id: order.id, version: order.version, action: action, date: confirmed, reason: why
                    )
                } else {
                    try await service.decide(id: order.id, version: order.version, approve: false, reason: why)
                }
            }
            if saved { dismiss() }
        }
    }
}
