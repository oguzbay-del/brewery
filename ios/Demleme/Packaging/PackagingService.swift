import Foundation

/// The packaging work order operations that the iOS screens use.
protocol PackagingService: Sendable {
    func orders(status: String?) async throws -> [PackagingOrder]
    func order(id: String) async throws -> PackagingOrder
    func choices() async throws -> PackagingChoices
    func create(_ draft: PackagingOrderDraft) async throws
    func step(
        id: String,
        version: Int,
        action: PackagingOrderAction,
        completion: PackagingCompletion?
    ) async throws
}

struct LivePackagingService: PackagingService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys: RetryKeys = .shared

    private var base: LivePurchasingService {
        LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    func orders(status: String?) async throws -> [PackagingOrder] {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.packagingorder_list(
                .init(path: .init(workspace_id: id), query: .init(status: status))
            )
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try base.decode([PackagingOrder].self, from: capture)
    }

    func order(id orderID: String) async throws -> PackagingOrder {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.packagingorder_get(.init(path: .init(workspace_id: id, id: orderID)))
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try base.decode(PackagingOrder.self, from: capture)
    }

    func choices() async throws -> PackagingChoices {
        let id = try await base.workspaceID()
        let cards = LiveTradeCardsService(api: api, workspace: workspace)
        // The products are necessary. The other lists can be closed to a role.
        let products = try await cards.finishedProducts(TradeQuery(active: true)).items
        let tanks = (try? await LiveTankDetailService(api: api, workspace: workspace).tanks()) ?? []
        let batches = try? await LiveRecipeBatchListService(api: api)
            .batches(workspaceID: id, filters: BatchListFilters(sort: "-id"), cursor: nil)
        var items: [PurchasingItem] = []
        var itemsFailure: PurchasingFailure?
        do {
            items = try await base.items().items
        } catch {
            itemsFailure = PurchasingFailure(error)
        }
        return PackagingChoices(
            products: products.map { PackagingChoice(id: $0.id, name: "\($0.code) · \($0.name)") },
            vessels: tanks.map { PackagingChoice(id: $0.id, name: $0.name ?? $0.code ?? $0.id) },
            batches: (batches?.items ?? []).map { PackagingChoice(id: $0.id, name: "\($0.code) · \($0.name)") },
            items: items,
            itemsFailure: itemsFailure
        )
    }

    func create(_ draft: PackagingOrderDraft) async throws {
        let id = try await base.workspaceID()
        let body = Self.body(draft)
        let signature = try RetryKeys.Signature(operation: "packagingorder_create", workspaceID: id, body: body)
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.packagingorder_create(
                    .init(path: .init(workspace_id: id), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    static func body(_ draft: PackagingOrderDraft) -> Components.Schemas.NewPackagingOrder {
        let materials = draft.materials.map {
            Components.Schemas.NewOrderMaterial(
                purchase_item_id: $0.itemID,
                quantity: DailyInput.amount($0.quantity) ?? 0,
                unit: $0.unit
            )
        }
        return Components.Schemas.NewPackagingOrder(
            batch_id: draft.batchID.nonEmpty,
            code: draft.code.cleaned,
            finished_product_id: draft.productID,
            materials: materials,
            notes: draft.notes.nonEmpty,
            planned_on: draft.hasDate ? PurchasingFormat.string(from: draft.date) : nil,
            planned_quantity: Int32(draft.plannedQuantity.cleaned) ?? 0,
            planned_volume_l: DailyInput.amount(draft.plannedVolume),
            source_vessel_id: draft.vesselID.nonEmpty
        )
    }

    static func body(
        _ action: PackagingOrderAction,
        completion: PackagingCompletion?
    ) -> Components.Schemas.PackagingOrderStep {
        let used = completion?.used.sorted { $0.key < $1.key }.map {
            Components.Schemas.UsedMaterial(purchase_item_id: $0.key, quantity: DailyInput.amount($0.value) ?? 0)
        }
        return Components.Schemas.PackagingOrderStep(
            action: action.rawValue,
            actual_quantity: completion.flatMap { Int32($0.quantity.cleaned) },
            actual_volume_l: completion.flatMap { DailyInput.amount($0.volume) },
            loss_l: completion.flatMap { DailyInput.amount($0.loss) },
            used: used
        )
    }

    func step(
        id orderID: String,
        version: Int,
        action: PackagingOrderAction,
        completion: PackagingCompletion?
    ) async throws {
        let id = try await base.workspaceID()
        let output = try await api.client.packagingorder_status(
            .init(
                path: .init(workspace_id: id, id: orderID),
                headers: .init(If_hyphen_Match: "\"\(version)\""),
                body: .json(Self.body(action, completion: completion))
            )
        )
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }
}
