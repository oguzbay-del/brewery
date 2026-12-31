import SwiftUI

private enum LotSheet: Identifiable {
    case step(String)
    case adjust
    case edit

    var id: String {
        switch self {
        case let .step(status): status
        case .adjust: "adjust"
        case .edit: "edit"
        }
    }
}

/// One finished lot: its data, movements, containers, status steps and corrections.
struct FinishedLotView: View {
    @State private var store: FinishedLotStore
    @State private var sheet: LotSheet?
    let canManage: Bool
    let canRelease: Bool

    @MainActor
    init(service: any FinishedStockService, lotID: String, canManage: Bool, canRelease: Bool) {
        _store = State(initialValue: FinishedLotStore(service: service, lotID: lotID))
        self.canManage = canManage
        self.canRelease = canRelease
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { record in
            List {
                if store.isStale {
                    Callout(tone: .error, title: ReceivingText.stale)
                }
                header(record)
                actions(record.detail.lot)
                movements(record.detail.movements)
                containers(record.detail.containers)
            }
            .navigationTitle(record.detail.lot.lotCode)
            .refreshable { await store.load() }
        }
        .sheet(item: $sheet) { item in
            switch item {
            case let .step(status):
                FinishedLotStepForm(store: store, status: status)
            case .adjust:
                FinishedAdjustForm(store: store)
            case .edit:
                if case let .loaded(record) = store.phase {
                    FinishedLotEditForm(store: store, record: record)
                }
            }
        }
        .task { await store.load() }
    }

    private func header(_ record: FinishedLotRecord) -> some View {
        let lot = record.detail.lot
        let warehouse = lot.warehouseId.flatMap { record.warehouses[$0] } ?? FinishedStockText.noWarehouse
        return Section {
            LabeledContent(FinishedStockText.lotCode, value: lot.lotCode)
            LabeledContent(FinishedStockText.product, value: lot.productName ?? FinishedStockText.noProduct)
            LabeledContent(FinishedStockText.statusLabel, value: FinishedStockText.status(lot.status))
            LabeledContent(FinishedStockText.quantity, value: String(lot.quantity))
            LabeledContent(FinishedStockText.warehouse, value: warehouse)
            LabeledContent(FinishedStockText.packagedAt, value: FinishedStockText.time(lot.packagedAt))
            if let expires = lot.expiresOn {
                LabeledContent(FinishedStockText.expiresOn, value: PurchasingFormat.day(expires))
            }
            if let notes = lot.notes, !notes.isEmpty {
                LabeledContent(FinishedStockText.notes, value: notes)
            }
        }
    }

    @ViewBuilder
    private func actions(_ lot: FinishedLot) -> some View {
        let steps = FinishedLotStatusCode.steps(from: lot.status, canManage: canManage, canRelease: canRelease)
        let canAdjust = canManage && lot.status != "destroyed"
        // The server takes a correction of the data only for these two states.
        let canEdit = canManage && (lot.status == "quarantine" || lot.status == "blocked")
        if !steps.isEmpty || canAdjust || canEdit {
            Section {
                if canEdit {
                    Button(FinishedStockText.edit) {
                        store.clearNotice()
                        sheet = .edit
                    }
                    .accessibilityIdentifier("e68.edit")
                }
                ForEach(steps, id: \.self) { status in
                    Button(FinishedStockText.step(status), role: status == "destroyed" ? .destructive : nil) {
                        store.clearNotice()
                        sheet = .step(status)
                    }
                    .accessibilityIdentifier("e68.step.\(status)")
                }
                if canAdjust {
                    Button(FinishedStockText.adjust) {
                        store.clearNotice()
                        sheet = .adjust
                    }
                    .accessibilityIdentifier("e68.adjust")
                }
            }
        }
    }

    private func movements(_ movements: [FinishedMovement]) -> some View {
        Section(FinishedStockText.movements) {
            ForEach(movements) { movement in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text("\(FinishedStockText.movement(movement.kind)): \(movement.quantity)")
                    Text([FinishedStockText.time(movement.occurredAt), movement.reason]
                        .compactMap(\.self).joined(separator: " · "))
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    @ViewBuilder
    private func containers(_ containers: [FinishedContainer]) -> some View {
        if !containers.isEmpty {
            Section(FinishedStockText.containers) {
                ForEach(containers) { container in
                    Text(container.serialNumber)
                }
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}

/// Confirms one status step. A release needs no reason; a block and a destroy need one.
private struct FinishedLotStepForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    let store: FinishedLotStore
    let status: String

    private var needsReason: Bool { status != "sellable" }

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Callout(tone: .error, title: notice)
                }
                if needsReason {
                    TradeTextField(label: FinishedStockText.reason, text: $reason)
                }
            }
            .navigationTitle(FinishedStockText.step(status))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                PurchasingFormToolbar(
                    canSave: (!needsReason || reason.nonEmpty != nil) && !store.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
        }
    }

    private func save() {
        Task {
            if await store.changeStatus(to: status, reason: reason) { dismiss() }
        }
    }
}

/// No `newRetryDraft`: an equal correction keeps its key until a success or a final refusal,
/// also from a form that is opened again.
private struct FinishedAdjustForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft = FinishedAdjustmentDraft()
    let store: FinishedLotStore

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Callout(tone: .error, title: notice)
                }
                Section {
                    TradeTextField(
                        label: FinishedStockText.adjustQuantity,
                        text: $draft.quantity,
                        keyboard: .numbersAndPunctuation
                    )
                    TradeTextField(label: FinishedStockText.reason, text: $draft.reason)
                } footer: {
                    Text(FinishedStockText.adjustHint)
                }
            }
            .navigationTitle(FinishedStockText.adjust)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                PurchasingFormToolbar(
                    canSave: draft.isComplete && !store.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
        }
    }

    private func save() {
        Task {
            if await store.adjust(draft) { dismiss() }
        }
    }
}
