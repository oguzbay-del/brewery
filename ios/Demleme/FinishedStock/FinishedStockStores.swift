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

    let service: any FinishedStockService

    init(service: any FinishedStockService) {
        self.service = service
    }

    func load() async {
        do {
            let stock = try await service.stock()
            let lots = try await service.lots(status: status.nonEmpty)
            let warehouses = await service.warehouseNames()
            try Task.checkCancellation()
            phase = .loaded(FinishedStockOverview(stock: stock, lots: lots, warehouses: warehouses))
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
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
