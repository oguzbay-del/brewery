import SwiftUI

/// E76 expected deliveries: the orders that wait for goods, soonest first. The permission codes
/// only show or hide the edit controls; the server checks each request.
struct ExpectedDeliveriesView: View {
    @State private var store: ExpectedDeliveriesStore
    @State private var granted: Set<String> = []
    private let permissions: @Sendable () async -> Set<String>

    /// `permissions` gives nothing on the iPhone: the screen is then read only.
    @MainActor
    init(
        service: any GoodsReceiptService,
        permissions: @escaping @Sendable () async -> Set<String> = { [] }
    ) {
        _store = State(initialValue: ExpectedDeliveriesStore(service: service))
        self.permissions = permissions
    }

    private var canMove: Bool { granted.contains("stock.move") }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { orders in
            List {
                if orders.isEmpty {
                    Text(ReceivingText.empty)
                }
                ForEach(orders) { order in
                    NavigationLink {
                        DeliveryOrderView(
                            service: store.service,
                            orderID: order.orderId,
                            title: order.orderNumber,
                            canMove: canMove
                        )
                    } label: {
                        row(order)
                    }
                }
            }
            .refreshable { await store.load() }
        }
        .navigationTitle(ReceivingText.title)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink(ReceivingText.history) {
                    ReceiptHistoryView(service: store.service, canMove: canMove)
                }
                .accessibilityIdentifier("e76.history")
            }
        }
        .task { await store.load() }
        .task { granted = await permissions() }
        .accessibilityIdentifier("e76.deliveries")
    }

    private func row(_ order: ExpectedOrder) -> some View {
        let date = order.confirmedDate ?? order.expectedDate
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text("\(order.orderNumber) · \(order.supplierName)")
            Text([PurchasingText.code("order", order.status), date.map { PurchasingFormat.day($0) }]
                .compactMap(\.self).joined(separator: " · "))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}

/// The newest receipts of all orders. A fully received order is not in the open list, so a
/// reversal of it starts here.
struct ReceiptHistoryView: View {
    @State private var store: ReceiptHistoryStore
    let canMove: Bool

    @MainActor
    init(service: any GoodsReceiptService, canMove: Bool) {
        _store = State(initialValue: ReceiptHistoryStore(service: service))
        self.canMove = canMove
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { history in
            List {
                PurchasingMoreNotice(hasMore: history.orderNumbers.hasMore)
                if history.receipts.isEmpty {
                    Text(ReceivingText.emptyReceipts)
                }
                ForEach(history.receipts) { receipt in
                    let number = history.orderNumbers.byID[receipt.orderId] ?? ReceivingText.unknownOrder
                    NavigationLink {
                        DeliveryOrderView(
                            service: store.service, orderID: receipt.orderId, title: number, canMove: canMove
                        )
                    } label: {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(number)
                            Text(FinishedStockText.time(receipt.receivedAt))
                                .font(.subheadline)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                    }
                }
            }
            .refreshable { await store.load() }
        }
        .navigationTitle(ReceivingText.history)
        .task { await store.load() }
    }

    private func reload() {
        Task { await store.load() }
    }
}
