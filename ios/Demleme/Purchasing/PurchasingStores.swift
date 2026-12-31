import Foundation
import Observation

enum PurchasingPhase<Value: Equatable & Sendable>: Equatable, Sendable {
    case loading
    case failed(PurchasingFailure)
    case loaded(Value)
}

/// State of one write. The form stays open after a failure.
@MainActor
@Observable
final class PurchasingWriter {
    private(set) var isSaving = false
    var failure: PurchasingFailure?

    /// Runs `write`. Returns true when the server took it.
    func run(_ write: @Sendable () async throws -> Void) async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        do {
            try await write()
            return true
        } catch {
            failure = PurchasingFailure(error)
            return false
        }
    }
}

@MainActor
@Observable
final class SupplierListStore {
    private(set) var phase: PurchasingPhase<PurchasingList<PurchasingSupplier>> = .loading
    var search = ""
    /// Empty: every status.
    var status = ""

    let service: any PurchasingService

    init(service: any PurchasingService) {
        self.service = service
    }

    func load() async {
        do {
            let list = try await service.suppliers(search: search, status: status.nonEmpty)
            try Task.checkCancellation()
            phase = .loaded(list)
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}

struct SupplierRecord: Equatable, Sendable {
    let supplier: PurchasingSupplier
    var prices = PurchasingList<PurchasingPrice>()
    /// Why the price list did not load; `nil` when it did.
    var pricesFailure: PurchasingFailure?
    var documents: [PurchasingDocument] = []
    var documentsFailure: PurchasingFailure?
    /// Item names for the price rows. Empty when the role cannot read the items.
    var items = PurchasingList<PurchasingItem>()
    var itemsFailure: PurchasingFailure?

    /// The name of an item. An inactive or unreadable item has no name here.
    func itemName(_ id: String) -> String {
        items.items.first { $0.id == id }?.name ?? PurchasingText.text("item_unknown")
    }
}

@MainActor
@Observable
final class SupplierDetailStore {
    private(set) var phase: PurchasingPhase<SupplierRecord> = .loading

    let service: any PurchasingService
    let supplierID: String

    init(service: any PurchasingService, supplierID: String) {
        self.service = service
        self.supplierID = supplierID
    }

    func load() async {
        do {
            var record = SupplierRecord(supplier: try await service.supplier(id: supplierID))
            // Prices and documents can be closed to a role (cost permission); the card stays.
            do {
                record.prices = try await service.prices(supplierID: supplierID)
            } catch {
                record.pricesFailure = PurchasingFailure(error)
            }
            do {
                record.documents = try await service.documents(supplierID: supplierID)
            } catch {
                record.documentsFailure = PurchasingFailure(error)
            }
            do {
                record.items = try await service.items()
            } catch {
                record.itemsFailure = PurchasingFailure(error)
            }
            try Task.checkCancellation()
            phase = .loaded(record)
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}

@MainActor
@Observable
final class PurchaseOrderListStore {
    private(set) var phase: PurchasingPhase<PurchasingList<PurchasingOrder>> = .loading
    /// Empty: every status.
    var status: String

    let service: any PurchasingService

    init(service: any PurchasingService, status: String = "") {
        self.service = service
        self.status = status
    }

    func load() async {
        do {
            let list = try await service.orders(status: status.nonEmpty)
            try Task.checkCancellation()
            phase = .loaded(list)
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}

@MainActor
@Observable
final class PurchaseOrderDetailStore {
    private(set) var phase: PurchasingPhase<PurchasingOrder> = .loading

    let service: any PurchasingService
    let orderID: String

    init(service: any PurchasingService, orderID: String) {
        self.service = service
        self.orderID = orderID
    }

    func load() async {
        do {
            phase = .loaded(try await service.order(id: orderID))
        } catch {
            phase = .failed(PurchasingFailure(error))
        }
    }
}

struct PurchaseOrderChoices: Equatable, Sendable {
    /// Suppliers that can get a new order: all but the suspended and passive ones.
    let suppliers: [PurchasingSupplier]
    let warehouses: [PurchasingWarehouse]
    let items: [PurchasingItem]
    /// The pickers do not have all suppliers, warehouses or items.
    let hasMore: Bool
    /// Why the warehouse or item list did not load; `nil` when it did.
    var warehousesFailure: PurchasingFailure?
    var itemsFailure: PurchasingFailure?

    var loadFailure: PurchasingFailure? { warehousesFailure ?? itemsFailure }
}

@MainActor
@Observable
final class PurchaseOrderFormStore {
    private(set) var phase: PurchasingPhase<PurchaseOrderChoices> = .loading

    let service: any PurchasingService

    init(service: any PurchasingService) {
        self.service = service
    }

    func load() async {
        do {
            let suppliers = try await service.suppliers(search: "", status: nil)
            var warehouses = PurchasingList<PurchasingWarehouse>()
            var warehousesFailure: PurchasingFailure?
            do {
                warehouses = try await service.warehouses()
            } catch {
                warehousesFailure = PurchasingFailure(error)
            }
            var items = PurchasingList<PurchasingItem>()
            var itemsFailure: PurchasingFailure?
            do {
                items = try await service.items()
            } catch {
                itemsFailure = PurchasingFailure(error)
            }
            try Task.checkCancellation()
            phase = .loaded(
                PurchaseOrderChoices(
                    suppliers: suppliers.items.filter { $0.status == "approved" || $0.status == "candidate" },
                    warehouses: warehouses.items,
                    items: items.items,
                    hasMore: suppliers.hasMore || warehouses.hasMore || items.hasMore,
                    warehousesFailure: warehousesFailure,
                    itemsFailure: itemsFailure
                )
            )
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}
