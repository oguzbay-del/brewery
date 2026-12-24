import SwiftUI

/// A short task that a scanned tank, lot or keg offers (plan › iPhone kapsamı, "Saha görünümü").
enum ScanShortAction: String, CaseIterable, Identifiable, Sendable {
    case measure
    case closeStep = "close_step"
    case deduct
    case count
    case lotBatches = "batches"
    case cip

    var id: String { rawValue }

    /// Catalog key of the action text.
    var textKey: String { "scan.short_" + rawValue }

    /// The permissions that the server needs for the reads and the write of the action.
    var permissions: Set<String> {
        switch self {
        case .measure, .closeStep: ["batch.record", "recipe.view"]
        case .deduct, .count: ["stock.move"]
        case .lotBatches: ["recipe.view", "field.view"]
        case .cip: ["container.status"]
        }
    }

    var kinds: Set<ScanKind> {
        switch self {
        case .measure, .closeStep: [.vessel]
        case .deduct, .count, .lotBatches: [.lot]
        case .cip: [.vessel, .container]
        }
    }

    /// Measurement and step completion are in module `core`; CIP is in `production`.
    func isBlocked(production: Bool, stock: Bool) -> Bool {
        switch self {
        case .cip: production
        case .deduct, .count: stock
        case .measure, .closeStep, .lotBatches: false
        }
    }

    static func offered(kind: ScanKind, permissions: Set<String>) -> [ScanShortAction] {
        allCases.filter { $0.kinds.contains(kind) && $0.permissions.isSubset(of: permissions) }
    }
}

/// The batch in a scanned tank, from `tank_tour_get`; `nil` for an empty tank.
enum ScanTankBatch {
    static func batchID(vesselID: UUID, service: any TankPlacementService) async throws -> String? {
        let tanks = try await service.tanks()
        return tanks.first { $0.vesselID.caseInsensitiveCompare(vesselID.uuidString) == .orderedSame }?.batchID
    }
}

/// The buttons of the short actions. A tap opens a screen; a scan alone writes nothing.
struct ScanShortActionsView: View {
    let card: ScanCard
    let store: ScanStore
    let productionBlocked: Bool
    let stockBlocked: Bool
    @State private var shown: ScanShortAction?

    init(card: ScanCard, store: ScanStore, productionBlocked: Bool, stockBlocked: Bool) {
        self.card = card
        self.store = store
        self.productionBlocked = productionBlocked
        self.stockBlocked = stockBlocked
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            ForEach(store.shortActions(for: card.kind)) { action in
                Button(UiText.text(action.textKey)) { open(action) }
                    .buttonStyle(.gristoraSecondary)
                    .disabled(action.isBlocked(production: productionBlocked, stock: stockBlocked))
                    .accessibilityIdentifier("scan.short." + action.rawValue)
            }
        }
        .sheet(item: $shown) { action in
            if let live = store.live {
                destination(action, live: live)
            }
        }
    }

    private func open(_ action: ScanShortAction) {
        store.stock?.startDraft()
        shown = action
    }

    @ViewBuilder
    private func destination(_ action: ScanShortAction, live: AppLive) -> some View {
        switch action {
        case .measure, .closeStep:
            ScanTankActionView(live: live, vesselID: card.id, action: action)
        case .deduct:
            stockForm(.consume)
        case .count:
            stockForm(.count)
        case .lotBatches:
            ScanLotBatchesView(loader: LivePhoneE50Loader(api: live.api, workspace: live.workspace), lotID: card.id)
        case .cip:
            if let target = PhoneCipTarget(card) {
                PhoneCipRecordView(live: live, target: target) { await store.refreshCard() }
            }
        }
    }

    @ViewBuilder
    private func stockForm(_ kind: StockForm.Kind) -> some View {
        if let stock = store.stock {
            let id = card.id.uuidString.lowercased()
            let form = StockForm(kind: kind, targetID: id, title: card.label, unit: card.unit)
            StockFormView(form: form, store: stock) { await store.refreshCard() }
        }
    }
}

/// Measurement entry or step completion for the batch in the tank, with the screens of the batch.
private struct ScanTankActionView: View {
    let live: AppLive
    let vesselID: UUID
    let action: ScanShortAction

    @Environment(\.dismiss) private var dismiss
    @State private var load: DailyLoad<String?> = .loading

    var body: some View {
        NavigationStack {
            DailyLoadView(load: load, retry: { Task { await reload() } }, content: { content($0) })
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(UiText.text("scan.close")) { dismiss() }
                    }
                }
                .task { await reload() }
        }
    }

    @ViewBuilder
    private func content(_ batchID: String?) -> some View {
        if let batchID {
            if action == .measure {
                FermentationReadingsView(live: live, batchID: batchID, allowsEntry: true)
            } else {
                PaperTransferView(live: live, batchID: batchID, allowsTransfer: false)
            }
        } else {
            StateView(kind: .empty, title: UiText.text("scan.short_tank_empty"))
        }
    }

    private func reload() async {
        load = .loading
        do {
            let service = LiveTankPlacementService(api: live.api, workspace: live.workspace)
            load = .ready(try await ScanTankBatch.batchID(vesselID: vesselID, service: service))
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }
}

/// The batches that used a scanned lot (`lot_trace_get`), as on E50.
private struct ScanLotBatchesView: View {
    let loader: LivePhoneE50Loader
    let lotID: UUID

    @Environment(\.dismiss) private var dismiss
    @State private var load: DailyLoad<PhoneLotTracePresentation?> = .loading

    var body: some View {
        NavigationStack {
            DailyLoadView(load: load, retry: { Task { await reload() } }, content: { content($0) })
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(UiText.text("scan.close")) { dismiss() }
                    }
                }
                .task { await reload() }
        }
    }

    @ViewBuilder
    private func content(_ presentation: PhoneLotTracePresentation?) -> some View {
        if let presentation {
            PhoneLotTraceView(presentation: presentation)
        } else {
            StateView(kind: .empty, title: UiText.text("scan.error_not_found"))
        }
    }

    private func reload() async {
        load = .loading
        do {
            load = .ready(try await loader.load(lotCode: lotID.uuidString.lowercased()))
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }
}
