import Foundation

/// The stage 1 operations that the module text of `trade_master.rs` names: list, create, patch
/// and deactivate. There is no live implementation yet: the operations are not in the API
/// contract, so the generated client cannot call them. The adapter comes with the contract
/// (workspace, `Idempotency-Key` and `If-Match` stay inside it).
///
/// The server has no list of package types, so this stage does not create a finished product.
@MainActor
protocol TradeMasterService {
    func purchaseItems(_ query: TradeQuery) async throws -> TradePage<PurchaseItem>
    func createPurchaseItem(_ item: NewPurchaseItem) async throws
    func updatePurchaseItem(_ item: PurchaseItem, patch: PurchaseItemPatch) async throws
    func deactivatePurchaseItem(_ item: PurchaseItem) async throws

    func warehouses(_ query: TradeQuery) async throws -> TradePage<Warehouse>
    func createWarehouse(_ warehouse: NewWarehouse) async throws
    func updateWarehouse(_ warehouse: Warehouse, patch: WarehousePatch) async throws
    func deactivateWarehouse(_ warehouse: Warehouse) async throws

    func finishedProducts(_ query: TradeQuery) async throws -> TradePage<FinishedProduct>
    func updateFinishedProduct(_ product: FinishedProduct, patch: FinishedProductPatch) async throws
    func deactivateFinishedProduct(_ product: FinishedProduct) async throws
}
