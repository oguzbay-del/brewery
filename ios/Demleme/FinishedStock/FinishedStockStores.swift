import Foundation
import Observation

struct FinishedStockOverview: Equatable, Sendable {
    let stock: [FinishedStockRow]
    let lots: [FinishedLot]
    let warehouses: [String: String]
}

@MainActor
@Observable
final class FinishedStockStore {
    private(set) var phase: PurchasingPhase<FinishedStockOverview> = .loading
    /// Status filter of the lot list. Empty: every status.
    var status = ""
    /// Product filter of the lot list, set by a barcode. `nil`: every product.
    private(set) var productFilter: FinishedProduct?
    /// The product cards of the create form. `nil` until the first read.
    private(set) var products: [FinishedProduct]?
    private(set) var warehouses: [String: String] = [:]
    private(set) var isSaving = false
    /// Why the last scan or create failed.
    private(set) var notice: String?

    let service: any FinishedStockService

    init(service: any FinishedStockService) {
        self.service = service
    }

    func load() async {
        do {
            let stock = try await service.stock()
            let lots = try await service.lots(status: status.nonEmpty, productID: productFilter?.id)
            let warehouses = await service.warehouseNames()
            try Task.checkCancellation()
            phase = .loaded(FinishedStockOverview(stock: stock, lots: lots, warehouses: warehouses))
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }

    func clearNotice() {
        notice = nil
    }

    func clearProductFilter() {
        productFilter = nil
    }

    /// Shows the lots of the product with this barcode. It writes nothing.
    func showLots(barcode: String) async {
        notice = nil
        do {
            let all = try await service.products()
            guard let product = FinishedBarcode.product(for: barcode, in: all) else {
                notice = FinishedStockText.barcodeNoProduct
                return
            }
            productFilter = product
        } catch {
            notice = PurchasingFailure(error).message
        }
    }

    /// The choices of the create form. An inactive card takes no new lot.
    func loadChoices() async {
        do {
            let all = try await service.products()
            products = all.filter(\.active)
            warehouses = await service.warehouseNames()
        } catch {
            if !Task.isCancelled { notice = PurchasingFailure(error).message }
        }
    }

    func create(_ draft: FinishedLotCreateDraft) async -> Bool {
        guard draft.isComplete, !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        notice = nil
        do {
            try await service.createLot(draft)
        } catch {
            notice = Self.createNotice(error)
            await load()
            return false
        }
        await load()
        return true
    }

    private static func createNotice(_ error: any Error) -> String {
        let apiError = APIError.unwrap(error)
        if apiError?.code == "idempotency_in_progress" { return ReceivingText.stillRunning }
        if let status = apiError?.status, status == 409 || status == 422 {
            return FinishedStockText.createRefused
        }
        return PurchasingFailure(error).message
    }
}

struct FinishedLotRecord: Equatable, Sendable {
    let detail: FinishedLotDetail
    let warehouses: [String: String]
}

/// One lot with its status steps and corrections.
@MainActor
@Observable
final class FinishedLotStore {
    private(set) var phase: PurchasingPhase<FinishedLotRecord> = .loading
    private(set) var isSaving = false
    /// Why the last write failed, for the form that sent it.
    private(set) var notice: String?
    /// True when the last read failed and the screen still shows an older record.
    private(set) var isStale = false

    let service: any FinishedStockService
    let lotID: String

    init(service: any FinishedStockService, lotID: String) {
        self.service = service
        self.lotID = lotID
    }

    /// A second read keeps the old record on the screen, so an open form does not close.
    func load() async {
        do {
            let detail = try await service.lot(id: lotID)
            let warehouses = await service.warehouseNames()
            phase = .loaded(FinishedLotRecord(detail: detail, warehouses: warehouses))
            isStale = false
        } catch {
            if case .loaded = phase {
                if !Task.isCancelled { isStale = true }
                return
            }
            phase = .failed(PurchasingFailure(error))
        }
    }

    func clearNotice() {
        notice = nil
    }

    /// Sends the step with the version of the last read.
    func changeStatus(to status: String, reason: String) async -> Bool {
        guard case let .loaded(record) = phase else { return false }
        let version = record.detail.lot.version
        let why = reason.nonEmpty
        let refused = status == "sellable" ? FinishedStockText.releaseRefused : nil
        return await write(refused: refused) { [service, lotID] in
            try await service.changeStatus(id: lotID, version: version, status: status, reason: why)
        }
    }

    func adjust(_ draft: FinishedAdjustmentDraft) async -> Bool {
        guard let packages = draft.packages, let reason = draft.reason.nonEmpty else {
            notice = FinishedStockText.issueQuantity
            return false
        }
        return await write(refused: FinishedStockText.adjustRefused) { [service, lotID] in
            try await service.adjust(id: lotID, quantity: packages, reason: reason)
        }
    }

    /// Sends the changed fields with the version that the editor knows.
    func update(_ editor: FinishedLotEditor) async -> Bool {
        guard editor.hasChanges else { return false }
        return await write(refused: FinishedStockText.editRefused) { [service, lotID] in
            try await service.updateLot(id: lotID, editor: editor)
        }
    }

    /// Runs one write and reads the lot again, also after a failure: after a `412` the next try
    /// needs the new version, and after a lost answer the user sees what the server has.
    private func write(refused: String?, _ operation: @Sendable () async throws -> Void) async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        notice = nil
        do {
            try await operation()
        } catch {
            let apiError = APIError.unwrap(error)
            await load()
            if apiError?.code == "idempotency_in_progress" {
                notice = ReceivingText.stillRunning
            } else {
                let message = PurchasingFailure(error).message
                notice = apiError?.status == 409 ? refused ?? message : message
            }
            return false
        }
        await load()
        return true
    }
}
