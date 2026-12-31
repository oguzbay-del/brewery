import Foundation

/// The stage 1 operations of the server that the trade screens use. Nothing is deleted: a card
/// that is not used gets `active: false`.
protocol TradeCardsService: Sendable {
    func purchaseItems(_ query: TradeQuery) async throws -> TradePage<PurchaseItem>
    func createPurchaseItem(_ item: NewPurchaseItem) async throws
    func updatePurchaseItem(_ item: PurchaseItem, patch: PurchaseItemPatch) async throws
    func deactivatePurchaseItem(_ item: PurchaseItem) async throws

    func warehouses(_ query: TradeQuery) async throws -> TradePage<Warehouse>
    func createWarehouse(_ warehouse: NewWarehouse) async throws
    func updateWarehouse(_ warehouse: Warehouse, patch: WarehousePatch) async throws
    func deactivateWarehouse(_ warehouse: Warehouse) async throws

    /// The first page of the cards that match `search`.
    func linkOptions(_ kind: TradeLinkKind, search: String?) async throws -> TradePage<TradeLinkOption>
    func linkOption(_ kind: TradeLinkKind, id: String) async throws -> TradeLinkOption

    func finishedProducts(_ query: TradeQuery) async throws -> TradePage<FinishedProduct>
    func packageTypes() async throws -> [TradePackageType]
    func createFinishedProduct(_ product: NewFinishedProduct) async throws
    func updateFinishedProduct(_ product: FinishedProduct, patch: FinishedProductPatch) async throws
    func deactivateFinishedProduct(_ product: FinishedProduct) async throws
}

/// Page size of one list request.
private let pageSize: Int32 = 50

/// The live service. It uses the workspace, decoding and retry helpers of Purchasing.
struct LiveTradeCardsService: TradeCardsService {
    fileprivate let base: LivePurchasingService

    init(api: APIClient, workspace: WorkspaceResolver, retryKeys: RetryKeys = .shared) {
        base = LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    fileprivate var api: APIClient { base.api }

    /// Reads one page. `call` sends the request and checks the status.
    fileprivate func page<Record: Decodable & Sendable>(
        _ type: Record.Type,
        call: @Sendable () async throws -> Void
    ) async throws -> TradePage<Record> {
        let capture = APIResponseCapture()
        try await APIClient.capturing(capture, operation: call)
        let page = try base.decode(PurchasingPage<Record>.self, from: capture)
        return TradePage(items: page.items, nextCursor: page.nextCursor)
    }

    /// Sends a create with the idempotency key of its content.
    fileprivate func create(
        _ signature: RetryKeys.Signature,
        call: @escaping @Sendable () async throws -> Void
    ) async throws {
        try await base.retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key, operation: call)
        }
    }

    fileprivate func patchData(_ fields: [String: Any]) throws -> Data {
        try JSONSerialization.data(withJSONObject: fields)
    }

    fileprivate func ifMatch(_ version: Int) -> String { "\"\(version)\"" }
}

// MARK: - Purchase items

extension LiveTradeCardsService {

    func purchaseItems(_ query: TradeQuery) async throws -> TradePage<PurchaseItem> {
        let id = try await base.workspaceID()
        let api = api
        return try await page(PurchaseItem.self) {
            let output = try await api.client.purchaseitem_list(
                .init(
                    path: .init(workspace_id: id),
                    query: .init(q: query.search, active: query.active, limit: pageSize, cursor: query.cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func createPurchaseItem(_ item: NewPurchaseItem) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.NewPurchaseItem(
            base_unit: item.baseUnit,
            category: item.category,
            code: item.code,
            ingredient_id: item.ingredientID,
            min_stock: item.minStock,
            name: item.name,
            notes: item.notes,
            units: item.units.map {
                .init(factor: $0.factor, is_purchase_default: $0.isPurchaseDefault, unit: $0.unit)
            }
        )
        let signature = try RetryKeys.Signature(operation: "purchaseitem_create", workspaceID: id, body: body)
        let api = api
        try await create(signature) {
            let output = try await api.client.purchaseitem_create(
                .init(path: .init(workspace_id: id), body: .json(body))
            )
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func updatePurchaseItem(_ item: PurchaseItem, patch: PurchaseItemPatch) async throws {
        try await patchPurchaseItem(item, fields: patch.fields)
    }

    func deactivatePurchaseItem(_ item: PurchaseItem) async throws {
        try await patchPurchaseItem(item, fields: ["active": false])
    }

    private func patchPurchaseItem(_ item: PurchaseItem, fields: [String: Any]) async throws {
        let id = try await base.workspaceID()
        let data = try patchData(fields)
        let api = api
        let itemID = item.id
        try await APIClient.withBody(data, ifMatch: ifMatch(item.version)) {
            let output = try await api.client.purchaseitem_update(
                .init(
                    path: .init(workspace_id: id, id: itemID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

// MARK: - Links

extension LiveTradeCardsService {

    func linkOptions(_ kind: TradeLinkKind, search: String?) async throws -> TradePage<TradeLinkOption> {
        let id = try await base.workspaceID()
        let api = api
        return try await page(TradeLinkOption.self) {
            switch kind {
            case .ingredient:
                var query = Operations.ingredient_list.Input.Query()
                query.q = search
                query.limit = pageSize
                let output = try await api.client.ingredient_list(
                    .init(path: .init(workspace_id: id), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .recipe:
                var query = Operations.recipe_list.Input.Query()
                query.q = search
                query.limit = pageSize
                let output = try await api.client.recipe_list(
                    .init(path: .init(workspace_id: id), query: query)
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func linkOption(_ kind: TradeLinkKind, id optionID: String) async throws -> TradeLinkOption {
        let id = try await base.workspaceID()
        let api = api
        let capture = APIResponseCapture()
        try await APIClient.capturing(capture) {
            switch kind {
            case .ingredient:
                let output = try await api.client.ingredient_get(
                    .init(path: .init(workspace_id: id, id: optionID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .recipe:
                let output = try await api.client.recipe_get(.init(path: .init(workspace_id: id, id: optionID)))
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
        return try base.decode(TradeLinkOption.self, from: capture)
    }
}

// MARK: - Warehouses

extension LiveTradeCardsService {

    func warehouses(_ query: TradeQuery) async throws -> TradePage<Warehouse> {
        let id = try await base.workspaceID()
        let api = api
        return try await page(Warehouse.self) {
            let output = try await api.client.warehouse_list(
                .init(
                    path: .init(workspace_id: id),
                    query: .init(q: query.search, active: query.active, limit: pageSize, cursor: query.cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func createWarehouse(_ warehouse: NewWarehouse) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.NewWarehouse(
            address: warehouse.address,
            code: warehouse.code,
            is_default: warehouse.isDefault,
            name: warehouse.name,
            notes: warehouse.notes
        )
        let signature = try RetryKeys.Signature(operation: "warehouse_create", workspaceID: id, body: body)
        let api = api
        try await create(signature) {
            let output = try await api.client.warehouse_create(
                .init(path: .init(workspace_id: id), body: .json(body))
            )
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func updateWarehouse(_ warehouse: Warehouse, patch: WarehousePatch) async throws {
        try await patchWarehouse(warehouse, fields: patch.fields)
    }

    /// The server refuses an inactive default warehouse, so the default mark goes too.
    func deactivateWarehouse(_ warehouse: Warehouse) async throws {
        try await patchWarehouse(warehouse, fields: ["active": false, "is_default": false])
    }

    private func patchWarehouse(_ warehouse: Warehouse, fields: [String: Any]) async throws {
        let id = try await base.workspaceID()
        let data = try patchData(fields)
        let api = api
        let warehouseID = warehouse.id
        try await APIClient.withBody(data, ifMatch: ifMatch(warehouse.version)) {
            let output = try await api.client.warehouse_update(
                .init(
                    path: .init(workspace_id: id, id: warehouseID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

// MARK: - Finished products

extension LiveTradeCardsService {

    func finishedProducts(_ query: TradeQuery) async throws -> TradePage<FinishedProduct> {
        let id = try await base.workspaceID()
        let api = api
        return try await page(FinishedProduct.self) {
            let output = try await api.client.finishedproduct_list(
                .init(
                    path: .init(workspace_id: id),
                    query: .init(q: query.search, active: query.active, limit: pageSize, cursor: query.cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func packageTypes() async throws -> [TradePackageType] {
        let id = try await base.workspaceID()
        let output = try await api.client.package_type_list(.init(path: .init(workspace_id: id)))
        guard case let .ok(ok) = output else { throw PurchasingServiceError.unreadableResponse }
        return try ok.body.json.items.map { TradePackageType(id: $0.id, name: $0.name) }
    }

    func createFinishedProduct(_ product: NewFinishedProduct) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.NewFinishedProduct(
            barcode: product.barcode,
            code: product.code,
            deposit_amount: product.depositAmount,
            deposit_currency: product.depositCurrency,
            name: product.name,
            notes: product.notes,
            package_type_id: product.packageTypeID,
            recipe_id: product.recipeID,
            shelf_life_days: product.shelfLifeDays.map { Int32($0) }
        )
        let signature = try RetryKeys.Signature(operation: "finishedproduct_create", workspaceID: id, body: body)
        let api = api
        try await create(signature) {
            let output = try await api.client.finishedproduct_create(
                .init(path: .init(workspace_id: id), body: .json(body))
            )
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func updateFinishedProduct(_ product: FinishedProduct, patch: FinishedProductPatch) async throws {
        try await patchFinishedProduct(product, fields: patch.fields)
    }

    func deactivateFinishedProduct(_ product: FinishedProduct) async throws {
        try await patchFinishedProduct(product, fields: ["active": false])
    }

    private func patchFinishedProduct(_ product: FinishedProduct, fields: [String: Any]) async throws {
        let id = try await base.workspaceID()
        let data = try patchData(fields)
        let api = api
        let productID = product.id
        try await APIClient.withBody(data, ifMatch: ifMatch(product.version)) {
            let output = try await api.client.finishedproduct_update(
                .init(
                    path: .init(workspace_id: id, id: productID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}
