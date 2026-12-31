import SwiftUI

private struct ReversalTarget: Identifiable {
    let receiptID: String
    let line: GoodsReceiptLine
    let name: String

    var id: String { line.id }
}

private enum DeliverySheet: Identifiable {
    case receive(ExpectedOrder, PurchasingList<PurchasingWarehouse>)
    case reverse(ReversalTarget)

    var id: String {
        switch self {
        case let .receive(order, _): order.orderId
        case let .reverse(target): target.id
        }
    }
}

/// One order: its open lines, the goods receipt and the receipts with their reversals.
struct DeliveryOrderView: View {
    @State private var store: DeliveryOrderStore
    @State private var sheet: DeliverySheet?
    let title: String
    let canMove: Bool

    @MainActor
    init(service: any GoodsReceiptService, orderID: String, title: String, canMove: Bool) {
        _store = State(initialValue: DeliveryOrderStore(service: service, orderID: orderID))
        self.title = title
        self.canMove = canMove
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { record in
            List {
                if store.isStale {
                    Callout(tone: .error, title: ReceivingText.stale)
                }
                if let open = record.open {
                    openOrder(open, warehouses: record.warehouses)
                }
                receipts(record)
            }
            .refreshable { await store.load() }
        }
        .navigationTitle(title)
        .sheet(item: $sheet, onDismiss: reload) { item in
            switch item {
            case let .receive(order, warehouses):
                ReceiptFormView(service: store.service, order: order, warehouses: warehouses)
            case let .reverse(target):
                ReversalFormView(
                    service: store.service,
                    receiptID: target.receiptID,
                    line: target.line,
                    name: target.name
                )
            }
        }
        .task { await store.load() }
    }

    private func openOrder(_ order: ExpectedOrder, warehouses: PurchasingList<PurchasingWarehouse>) -> some View {
        Section(ReceivingText.lines) {
            LabeledContent(order.supplierName, value: PurchasingText.code("order", order.status))
            if let date = order.expectedDate {
                LabeledContent(ReceivingText.expectedDate, value: PurchasingFormat.day(date))
            }
            if let date = order.confirmedDate {
                LabeledContent(ReceivingText.confirmedDate, value: PurchasingFormat.day(date))
            }
            ForEach(order.lines) { line in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(line.description)
                    Text(progress(line))
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                }
                .accessibilityElement(children: .combine)
            }
            if canMove {
                Button(ReceivingText.receive) { sheet = .receive(order, warehouses) }
                    .accessibilityIdentifier("e76.receive")
            }
        }
    }

    private func progress(_ line: ExpectedLine) -> String {
        let ordered = ReceivingText.amount(line.quantity, line.unit)
        let received = ReceivingText.amount(line.receivedQuantity, line.unit)
        return "\(ReceivingText.ordered): \(ordered) · \(ReceivingText.received): \(received)"
    }

    private func receipts(_ record: DeliveryRecord) -> some View {
        Section(ReceivingText.history) {
            if record.receipts.isEmpty {
                Text(ReceivingText.emptyReceipts)
            }
            ForEach(record.receipts) { receipt in
                Text([FinishedStockText.time(receipt.receivedAt), receipt.notes]
                    .compactMap(\.self).joined(separator: " · "))
                    .font(.headline)
                ForEach(receipt.lines) { line in
                    receiptLine(line, receiptID: receipt.id, name: record.lineName(line.orderLineId))
                }
            }
        }
    }

    private func receiptLine(_ line: GoodsReceiptLine, receiptID: String, name: String) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text("\(name): \(ReceivingText.amount(line.quantity, line.unit))")
            if line.reversedQuantity > 0 {
                Text("\(ReceivingText.reversed): \(ReceivingText.amount(line.reversedQuantity, line.unit))")
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            if line.overTolerance {
                Text(ReceivingText.overTolerance)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            if canMove && line.canReverse {
                Button(ReceivingText.reverse, role: .destructive) {
                    sheet = .reverse(ReversalTarget(receiptID: receiptID, line: line, name: name))
                }
                .buttonStyle(.borderless)
                .accessibilityIdentifier("e76.reverse")
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}
