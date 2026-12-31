import SwiftUI

/// E75 purchase orders. The approval box is this list with the status `pending_approval`.
struct PurchaseOrdersView: View {
    @State private var store: PurchaseOrderListStore
    @State private var showsForm = false
    let canEdit: Bool
    private let isApprovalBox: Bool

    @MainActor
    init(service: any PurchasingService, canEdit: Bool, isApprovalBox: Bool = false) {
        let status = isApprovalBox ? "pending_approval" : ""
        _store = State(initialValue: PurchaseOrderListStore(service: service, status: status))
        self.canEdit = canEdit
        self.isApprovalBox = isApprovalBox
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { orders in
            list(orders)
        }
        .navigationTitle(PurchasingText.text(isApprovalBox ? "approvals" : "title_orders"))
        .toolbar { listToolbar }
        .task(id: store.status) { await store.load() }
        .sheet(isPresented: $showsForm, onDismiss: reload) {
            PurchaseOrderFormView(service: store.service, order: nil)
        }
        .accessibilityIdentifier("e75.orders")
    }

    @ViewBuilder
    private func list(_ orders: PurchasingList<PurchasingOrder>) -> some View {
        if orders.items.isEmpty {
            StateView(kind: .empty, title: PurchasingText.text(isApprovalBox ? "empty_approvals" : "empty_orders"))
        } else {
            List {
                ForEach(orders.items) { order in
                    NavigationLink {
                        PurchaseOrderDetailView(service: store.service, orderID: order.id, canEdit: canEdit)
                    } label: {
                        row(order)
                    }
                }
                PurchasingMoreNotice(hasMore: orders.hasMore)
            }
            .refreshable { await store.load() }
        }
    }

    private func row(_ order: PurchasingOrder) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text("\(order.orderNumber) · \(order.supplierName)")
            Text(summary(order))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    private func summary(_ order: PurchasingOrder) -> String {
        let status = PurchasingText.code("order", order.status)
        let total = PurchasingFormat.money(order.totalAmount, order.currency)
        return "\(status) · \(total)"
    }

    @ToolbarContentBuilder
    private var listToolbar: some ToolbarContent {
        if !isApprovalBox {
            ToolbarItem(placement: .topBarTrailing) {
                Picker(PurchasingText.text("status"), selection: $store.status) {
                    Text(PurchasingText.text("all")).tag("")
                    ForEach(PurchasingOrderStatus.all, id: \.self) { code in
                        Text(PurchasingText.code("order", code)).tag(code)
                    }
                }
            }
        }
        if canEdit && !isApprovalBox {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    showsForm = true
                } label: {
                    Label(PurchasingText.text("new_order"), systemImage: "plus")
                }
                .accessibilityIdentifier("e75.new")
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}
