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
    let orderNumbers: [String: String]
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
    let warehouses: [PurchasingWarehouse]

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
        } catch {
            if case .loaded = phase { return }
            phase = .failed(PurchasingFailure(error))
        }
    }
}

/// The form of one goods receipt. It lives as long as the form: each content keeps its
/// `client_receipt_id`, so a retry books the goods one time only, and a changed receipt gets a
/// new id.
@MainActor
@Observable
final class ReceiptFormStore {
    var draft: ReceiptDraft
    private(set) var isSaving = false
    private(set) var notice: String?

    private let service: any GoodsReceiptService
    private let orderID: String
    private let locale: Locale
    private var clientIDs: [ReceiptContent: String] = [:]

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
            notice = Self.message(error)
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
            let clientID = clientIDs[content] ?? UUID().uuidString.lowercased()
            clientIDs[content] = clientID
            try await service.receive(content, clientReceiptID: clientID)
            return true
        } catch {
            notice = Self.message(error)
            return false
        }
    }

    private static func message(_ error: any Error) -> String {
        if let invalid = error as? ReceiptInvalid { return ReceivingText.issue(invalid.issue) }
        return APIError.unwrap(error)?.status == 409
            ? ReceivingText.receiptRefused : PurchasingFailure(error).message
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
        } catch let invalid as ReceiptInvalid {
            notice = ReceivingText.issue(invalid.issue)
        } catch {
            notice = APIError.unwrap(error)?.status == 409
                ? ReceivingText.reverseRefused : PurchasingFailure(error).message
        }
        return false
    }
}
