import Foundation
import Observation

@MainActor
@Observable
final class ExpectedDeliveriesStore {
    private(set) var phase: PurchasingPhase<[ExpectedOrder]> = .loading

    let service: any GoodsReceiptService

    init(service: any GoodsReceiptService) {
        self.service = service
    }

    func load() async {
        do {
            phase = .loaded(try await service.openOrders())
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}

struct ReceiptHistory: Equatable, Sendable {
    let receipts: [GoodsReceipt]
    let orderNumbers: OrderNumbers
}

@MainActor
@Observable
final class ReceiptHistoryStore {
    private(set) var phase: PurchasingPhase<ReceiptHistory> = .loading

    let service: any GoodsReceiptService

    init(service: any GoodsReceiptService) {
        self.service = service
    }

    func load() async {
        do {
            let receipts = try await service.receipts(orderID: nil)
            let numbers = await service.orderNumbers()
            phase = .loaded(ReceiptHistory(receipts: receipts, orderNumbers: numbers))
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}

struct DeliveryRecord: Equatable, Sendable {
    /// `nil` when the order does not wait for goods.
    let open: ExpectedOrder?
    /// `nil` when the order cannot be read; the line names are then missing.
    let order: PurchasingOrder?
    let receipts: [GoodsReceipt]
    let warehouses: PurchasingList<PurchasingWarehouse>

    func lineName(_ orderLineID: String) -> String {
        order?.lines.first { $0.id == orderLineID }?.description
            ?? open?.lines.first { $0.orderLineId == orderLineID }?.description
            ?? ReceivingText.unknownLine
    }
}

/// One order: what it waits for, and its receipts.
@MainActor
@Observable
final class DeliveryOrderStore {
    private(set) var phase: PurchasingPhase<DeliveryRecord> = .loading

    /// True when the last read failed and the screen still shows an older record.
    private(set) var isStale = false

    let service: any GoodsReceiptService
    let orderID: String

    init(service: any GoodsReceiptService, orderID: String) {
        self.service = service
        self.orderID = orderID
    }

    /// A second read keeps the old record on the screen, so an open form does not close.
    func load() async {
        do {
            let open = try await service.openOrders().first { $0.orderId == orderID }
            let receipts = try await service.receipts(orderID: orderID)
            let order = try? await service.order(id: orderID)
            let warehouses = await service.warehouses()
            phase = .loaded(
                DeliveryRecord(open: open, order: order, receipts: receipts, warehouses: warehouses)
            )
            isStale = false
        } catch {
            if case .loaded = phase {
                if !Task.isCancelled { isStale = true }
                return
            }
            phase = .failed(PurchasingFailure(error))
        }
    }
}

/// The message of a failed receipt or reversal. `refused` is the text of a `409` that is not a
/// first request that still runs.
private func writeMessage(_ error: any Error, refused: String) -> String {
    if let invalid = error as? ReceiptInvalid { return ReceivingText.issue(invalid.issue) }
    let apiError = APIError.unwrap(error)
    if apiError?.code == "idempotency_in_progress" { return ReceivingText.stillRunning }
    return apiError?.status == 409 ? refused : PurchasingFailure(error).message
}

/// The form of one goods receipt. The service keeps the `client_receipt_id` of each content, so
/// a retry books the goods one time only, and a changed receipt gets a new id.
@MainActor
@Observable
final class ReceiptFormStore {
    var draft: ReceiptDraft
    private(set) var isSaving = false
    private(set) var notice: String?

    private let service: any GoodsReceiptService
    private let orderID: String
    private let locale: Locale

    init(service: any GoodsReceiptService, order: ExpectedOrder, locale: Locale = .current) {
        self.service = service
        orderID = order.orderId
        self.locale = locale
        draft = ReceiptDraft(order: order)
    }

    /// Checks the input. `false` sets `notice`.
    func check() -> Bool {
        do {
            _ = try draft.content(orderID: orderID, locale: locale)
            notice = nil
            return true
        } catch {
            notice = writeMessage(error, refused: ReceivingText.receiptRefused)
            return false
        }
    }

    func submit() async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        notice = nil
        do {
            let content = try draft.content(orderID: orderID, locale: locale)
            try await service.receive(content)
            return true
        } catch {
            notice = writeMessage(error, refused: ReceivingText.receiptRefused)
            return false
        }
    }
}

@MainActor
@Observable
final class ReversalFormStore {
    var draft = ReversalDraft()
    private(set) var isSaving = false
    private(set) var notice: String?

    private let service: any GoodsReceiptService
    private let receiptID: String
    private let lineID: String
    private let locale: Locale

    init(service: any GoodsReceiptService, receiptID: String, lineID: String, locale: Locale = .current) {
        self.service = service
        self.receiptID = receiptID
        self.lineID = lineID
        self.locale = locale
    }

    func submit() async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        notice = nil
        do {
            let values = try draft.values(locale: locale)
            try await service.reverse(
                receiptID: receiptID, lineID: lineID, quantity: values.quantity, reason: values.reason
            )
            return true
        } catch {
            notice = writeMessage(error, refused: ReceivingText.reverseRefused)
            return false
        }
    }
}
