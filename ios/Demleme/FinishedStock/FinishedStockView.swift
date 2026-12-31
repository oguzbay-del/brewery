import SwiftUI

private enum StockPane: Hashable {
    case stock
    case lots
}

/// E68 finished stock: the stock by product and warehouse, and the lots. The permission codes
/// only show or hide the edit controls; the server checks each request.
struct FinishedStockView: View {
    @State private var store: FinishedStockStore
    @State private var pane = StockPane.stock
    @State private var granted: Set<String> = []
    @State private var creates = false
    @State private var scans = false
    @State private var scannedCode: String?
    private let permissions: @Sendable () async -> Set<String>
    private let allowsScan: Bool

    /// `permissions` gives nothing on the iPhone: the screen is then read only. The barcode
    /// filter is an iPad control.
    @MainActor
    init(
        service: any FinishedStockService,
        allowsScan: Bool = false,
        permissions: @escaping @Sendable () async -> Set<String> = { [] }
    ) {
        _store = State(initialValue: FinishedStockStore(service: service))
        self.permissions = permissions
        self.allowsScan = allowsScan
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { overview in
            List {
                Picker(FinishedStockText.view, selection: $pane) {
                    Text(FinishedStockText.stock).tag(StockPane.stock)
                    Text(FinishedStockText.lots).tag(StockPane.lots)
                }
                .pickerStyle(.segmented)
                switch pane {
                case .stock: stockRows(overview)
                case .lots: lotRows(overview)
                }
            }
            .refreshable { await store.load() }
        }
        .navigationTitle(FinishedStockText.title)
        .toolbar {
            if granted.contains("packaging.manage") {
                Button(FinishedStockText.create, systemImage: "plus") {
                    store.clearNotice()
                    creates = true
                }
                .accessibilityIdentifier("e68.create")
            }
        }
        .sheet(isPresented: $creates) { FinishedLotCreateForm(store: store) }
        .sheet(isPresented: $scans, onDismiss: showScanned) {
            BarcodeCaptureView { scannedCode = $0 }
        }
        .task(id: [store.status, store.productFilter?.id ?? ""]) { await store.load() }
        .task { granted = await permissions() }
        .accessibilityIdentifier("e68.stock")
    }

    @ViewBuilder
    private func stockRows(_ overview: FinishedStockOverview) -> some View {
        if overview.stock.isEmpty {
            Text(FinishedStockText.emptyStock)
        }
        ForEach(overview.stock) { row in
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(row.productName ?? FinishedStockText.noProduct)
                    .font(.headline)
                Text(warehouseName(row.warehouseId, overview))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                Text(FinishedStockText.totals(row))
                    .font(.subheadline)
            }
            .accessibilityElement(children: .combine)
        }
    }

    @ViewBuilder
    private func lotRows(_ overview: FinishedStockOverview) -> some View {
        Picker(FinishedStockText.statusLabel, selection: $store.status) {
            Text(FinishedStockText.statusAll).tag("")
            ForEach(FinishedLotStatusCode.all, id: \.self) { code in
                Text(FinishedStockText.status(code)).tag(code)
            }
        }
        if allowsScan {
            Button(FinishedStockText.scanBarcode, systemImage: "barcode.viewfinder") {
                store.clearNotice()
                scans = true
            }
            .accessibilityIdentifier("e68.scan")
            if let notice = store.notice, !creates {
                Callout(tone: .warning, title: notice)
            }
            if let product = store.productFilter {
                LabeledContent(FinishedStockText.product, value: product.name)
                Button(FinishedStockText.showAllProducts) { store.clearProductFilter() }
            }
        }
        if overview.lots.isEmpty {
            Text(FinishedStockText.emptyLots)
        }
        ForEach(overview.lots) { lot in
            NavigationLink {
                FinishedLotView(
                    service: store.service,
                    lotID: lot.id,
                    canManage: granted.contains("packaging.manage"),
                    canRelease: granted.contains("release.approve")
                )
            } label: {
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text("\(lot.lotCode) · \(lot.productName ?? FinishedStockText.noProduct)")
                    Text("\(FinishedStockText.status(lot.status)) · \(FinishedStockText.quantity): \(lot.quantity)")
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
        }
    }

    private func warehouseName(_ id: String?, _ overview: FinishedStockOverview) -> String {
        id.flatMap { overview.warehouses[$0] } ?? FinishedStockText.noWarehouse
    }

    /// Runs after the scanner closed.
    private func showScanned() {
        guard let code = scannedCode else { return }
        scannedCode = nil
        Task { await store.showLots(barcode: code) }
    }

    private func reload() {
        Task { await store.load() }
    }
}
