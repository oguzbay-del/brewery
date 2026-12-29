import SwiftUI

struct IPadE31ReceivingView: View {
    private enum Sheet: String, Identifiable {
        case receive
        case update
        case count

        var id: String { rawValue }
    }

    @State private var store: IPadE31ReceivingStore
    @State private var sheet: Sheet?
    @State private var receiveDraft = ReceivingDraft(
        ingredientID: "",
        quantity: 0,
        lotCode: "",
        unit: ""
    )
    @State private var updateDraft = LotUpdateDraft(lotID: "", note: "")
    @State private var countDraft = StockMoveDraft(
        lotID: "",
        countedQuantity: 0,
        reason: ""
    )

    init(service: any IPadE31ReceivingService) {
        _store = State(initialValue: IPadE31ReceivingStore(service: service))
    }

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(UiText.text("stock_receiving.title"))
                .toolbar { toolbar }
                .task { await store.load() }
                .sheet(item: $sheet) { which in
                    sheetContent(which)
                }
        }
    }

    private var isDetail: Bool {
        if case .detail = store.phase { return true }
        return false
    }

    private var currentLotID: String? {
        if case let .detail(_, lotID, _) = store.phase { return lotID }
        return nil
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text("stock_receiving.loading"))
        case .empty:
            emptyView
        case let .ready(snapshot):
            list(snapshot, isDetail: false)
        case let .detail(snapshot, _, _):
            list(snapshot, isDetail: true)
        case let .permission(failure), let .failed(failure):
            failureView(failure)
        }
    }

    private var emptyView: some View {
        VStack(spacing: DemlemeMetric.space2) {
            Image(systemName: "shippingbox")
                .font(.largeTitle)
                .foregroundStyle(DemlemeColor.label2)
            Text(UiText.text("stock_receiving.no_lots"))
                .fixedSize(horizontal: false, vertical: true)
                .multilineTextAlignment(.center)
        }
        .padding(DemlemeMetric.space4)
    }

    private func failureView(_ failure: IPadScreenFailure) -> some View {
        let message: String = {
            switch failure {
            case .signInRequired, .forbidden, .noWorkspace:
                UiText.text("stock_receiving.denied")
            case .unavailable, .request:
                UiText.text("stock_receiving.load_error")
            }
        }()
        return VStack(spacing: DemlemeMetric.space3) {
            Image(systemName: "exclamationmark.triangle")
                .font(.largeTitle)
                .foregroundStyle(DemlemeColor.label2)
            Text(message)
                .fixedSize(horizontal: false, vertical: true)
                .multilineTextAlignment(.center)
            Button(UiText.text("stock_receiving.retry")) {
                Task { await store.reload() }
            }
        }
        .padding(DemlemeMetric.space4)
    }

    private func list(_ snapshot: IPadScreenSnapshot, isDetail: Bool) -> some View {
        List {
            ForEach(Array(snapshot.sections.enumerated()), id: \.offset) { _, section in
                Section {
                    ForEach(section.records, id: \.id) { record in
                        if isDetail {
                            recordRow(record)
                        } else {
                            Button {
                                Task {
                                    await store.open(lotID: record.id, title: record.title)
                                }
                            } label: {
                                recordRow(record)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } header: {
                    Text(section.title)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .listStyle(.insetGrouped)
    }

    /// A vertical row. The text wraps, so it is not clipped at the largest
    /// Dynamic Type size.
    private func recordRow(_ record: IPadScreenRecord) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(record.title)
                .font(.headline)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(Array(record.fields.enumerated()), id: \.offset) { _, field in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(field.label)
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label2)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(field.value)
                        .font(.body)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        if isDetail {
            ToolbarItem(placement: .cancellationAction) {
                Button {
                    store.closeDetail()
                } label: {
                    Label(
                        UiText.text("containers.close_detail"),
                        systemImage: "chevron.backward"
                    )
                }
            }
        }
        ToolbarItemGroup(placement: .primaryAction) {
            if isDetail {
                Button {
                    guard let lotID = currentLotID else { return }
                    updateDraft = LotUpdateDraft(lotID: lotID, note: "")
                    store.startDraft()
                    sheet = .update
                } label: {
                    Label(
                        UiText.text("stock_receiving.stock_lot"),
                        systemImage: "square.and.pencil"
                    )
                }
                Button {
                    guard let lotID = currentLotID else { return }
                    countDraft = StockMoveDraft(lotID: lotID, countedQuantity: 0, reason: "")
                    store.startDraft()
                    sheet = .count
                } label: {
                    Label(
                        UiText.text("stock_receiving.count_title"),
                        systemImage: "number"
                    )
                }
            }
            Button {
                receiveDraft = ReceivingDraft(
                    ingredientID: "",
                    quantity: 0,
                    lotCode: "",
                    unit: ""
                )
                store.startDraft()
                sheet = .receive
            } label: {
                Label(
                    UiText.text("stock_receiving.receive"),
                    systemImage: "tray.and.arrow.down"
                )
            }
            .disabled(store.isSubmitting)
        }
    }
}

private extension IPadE31ReceivingView {
    @ViewBuilder
    private func sheetContent(_ which: Sheet) -> some View {
        switch which {
        case .receive:
            receiveSheet
        case .update:
            updateSheet
        case .count:
            countSheet
        }
    }

    @ViewBuilder
    private var writeFailure: some View {
        if let message = store.writeFailureMessage {
            Callout(tone: .error, title: message)
        }
    }

    private var receiveSheet: some View {
        NavigationStack {
            Form {
                writeFailure
                TextField(
                    UiText.text("inventory.ingredient_id"),
                    text: $receiveDraft.ingredientID
                )
                TextField(
                    UiText.text("stock_receiving.lot_code"),
                    text: $receiveDraft.lotCode
                )
                TextField(
                    UiText.text("stock_receiving.quantity"),
                    value: $receiveDraft.quantity,
                    format: .number
                )
                .keyboardType(.decimalPad)
                TextField(
                    UiText.text("stock_receiving.unit"),
                    text: $receiveDraft.unit
                )
            }
            .navigationTitle(UiText.text("stock_receiving.receipt_title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("scan.cancel")) { sheet = nil }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("stock_receiving.receive")) {
                        let draft = receiveDraft
                        Task {
                            if await store.receive(draft) { sheet = nil }
                        }
                    }
                    .disabled(store.isSubmitting)
                }
            }
        }
    }

    private var updateSheet: some View {
        NavigationStack {
            Form {
                writeFailure
                TextField(
                    UiText.text("inventory.notes"),
                    text: $updateDraft.note
                )
            }
            .navigationTitle(UiText.text("stock_receiving.stock_lot"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("scan.cancel")) { sheet = nil }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("stock_receiving.count")) {
                        let draft = updateDraft
                        Task {
                            if await store.updateLot(draft) { sheet = nil }
                        }
                    }
                    .disabled(store.isSubmitting)
                }
            }
        }
    }

    private var countSheet: some View {
        NavigationStack {
            Form {
                writeFailure
                TextField(
                    UiText.text("stock_receiving.quantity"),
                    value: $countDraft.countedQuantity,
                    format: .number
                )
                .keyboardType(.decimalPad)
                TextField(
                    UiText.text("inventory.notes"),
                    text: $countDraft.reason
                )
            }
            .navigationTitle(UiText.text("stock_receiving.count_title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("scan.cancel")) { sheet = nil }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("stock_receiving.count")) {
                        let draft = countDraft
                        Task {
                            if await store.move(draft) { sheet = nil }
                        }
                    }
                    .disabled(store.isSubmitting)
                }
            }
        }
    }
}
