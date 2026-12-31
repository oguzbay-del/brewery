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
    private(set) var phase: PurchasingPhase<[PurchasingSupplier]> = .loading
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
    let prices: [PurchasingPrice]
    let documents: [PurchasingDocument]
    /// Item names for the price rows. Empty when the role cannot read the items.
    let items: [PurchasingItem]

    func itemName(_ id: String) -> String {
        items.first { $0.id == id }?.name ?? id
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
            let supplier = try await service.supplier(id: supplierID)
            // Prices and documents can be closed to a role (cost permission); the card stays.
            let prices = (try? await service.prices(supplierID: supplierID)) ?? []
            let documents = (try? await service.documents(supplierID: supplierID)) ?? []
            let items = (try? await service.items()) ?? []
            phase = .loaded(
                SupplierRecord(supplier: supplier, prices: prices, documents: documents, items: items)
            )
        } catch {
            phase = .failed(PurchasingFailure(error))
        }
    }
}

@MainActor
@Observable
final class PurchaseOrderListStore {
    private(set) var phase: PurchasingPhase<[PurchasingOrder]> = .loading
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
                .filter { $0.status == "approved" || $0.status == "candidate" }
            let warehouses = (try? await service.warehouses()) ?? []
            let items = (try? await service.items()) ?? []
            phase = .loaded(PurchaseOrderChoices(suppliers: suppliers, warehouses: warehouses, items: items))
        } catch {
            phase = .failed(PurchasingFailure(error))
        }
    }
}
