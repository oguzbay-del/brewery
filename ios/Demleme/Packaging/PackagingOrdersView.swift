import SwiftUI

/// E77 packaging work orders (iPad; a Business workspace only). The server checks each request.
struct PackagingOrdersView: View {
    @State private var store: PackagingListStore
    @State private var showsForm = false

    @MainActor
    init(service: any PackagingService, permissions: @escaping @Sendable () async -> Set<String>) {
        _store = State(initialValue: PackagingListStore(service: service, permissions: permissions))
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { orders in
            list(orders)
        }
        .navigationTitle(PackagingText.text("title"))
        .toolbar { listToolbar }
        .task(id: store.status) { await store.load() }
        .sheet(isPresented: $showsForm, onDismiss: reload) {
            PackagingOrderFormView(service: store.service)
        }
        .accessibilityIdentifier("e77.orders")
    }

    @ViewBuilder
    private func list(_ orders: [PackagingOrder]) -> some View {
        if orders.isEmpty {
            StateView(kind: .empty, title: PackagingText.text("empty"))
        } else {
            List(orders) { order in
                NavigationLink {
                    PackagingOrderDetailView(service: store.service, orderID: order.id, canEdit: store.canEdit)
                } label: {
                    row(order)
                }
            }
            .refreshable { await store.load() }
        }
    }

    private func row(_ order: PackagingOrder) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text("\(order.code) · \(order.productName)")
            Text(summary(order))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    private func summary(_ order: PackagingOrder) -> String {
        let status = PackagingText.code("status", order.status)
        let day = PurchasingFormat.day(order.plannedOn)
        return "\(status) · \(order.plannedQuantity) · \(day)"
    }

    @ToolbarContentBuilder
    private var listToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Picker(PackagingText.text("status"), selection: $store.status) {
                Text(PackagingText.text("all")).tag("")
                ForEach(PackagingOrderStatus.all, id: \.self) { code in
                    Text(PackagingText.code("status", code)).tag(code)
                }
            }
        }
        if store.canCreate {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    showsForm = true
                } label: {
                    Label(PackagingText.text("new"), systemImage: "plus")
                }
                .accessibilityIdentifier("e77.new")
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}
