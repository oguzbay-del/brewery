import Foundation
import Observation

/// Text of the packaging work orders, from the catalog group `packaging_orders`.
enum PackagingText {
    static func text(_ key: String) -> String {
        UiText.text("packaging_orders.\(key)")
    }

    static func code(_ prefix: String, _ value: String) -> String {
        UiText.text("packaging_orders.\(prefix)_\(value)", fallback: value)
    }
}

@MainActor
@Observable
final class PackagingListStore {
    private(set) var phase: PurchasingPhase<[PackagingOrder]> = .loading
    private(set) var canEdit = false
    /// A new order also needs the right to read the products.
    private(set) var canCreate = false
    /// Empty: every status.
    var status = ""

    let service: any PackagingService
    private let permissions: @Sendable () async -> Set<String>

    init(service: any PackagingService, permissions: @escaping @Sendable () async -> Set<String>) {
        self.service = service
        self.permissions = permissions
    }

    func load() async {
        let granted = await permissions()
        canEdit = granted.contains("packaging.manage")
        canCreate = canEdit && !granted.isDisjoint(with: ["sales.view", "packaging.view"])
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
final class PackagingDetailStore {
    private(set) var phase: PurchasingPhase<PackagingOrder> = .loading

    let service: any PackagingService
    let orderID: String

    init(service: any PackagingService, orderID: String) {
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

/// One step of an order. After a `412` it reads the order again and keeps the typed values.
@MainActor
@Observable
final class PackagingStepStore {
    private(set) var order: PackagingOrder
    private(set) var isSaving = false
    private(set) var failure: PurchasingFailure?
    var completion: PackagingCompletion

    let action: PackagingOrderAction
    let service: any PackagingService

    init(service: any PackagingService, order: PackagingOrder, action: PackagingOrderAction) {
        self.service = service
        self.order = order
        self.action = action
        completion = PackagingCompletion(order)
    }

    var canSave: Bool {
        !isSaving && order.actions.contains(action) && (action != .complete || completion.isComplete)
    }

    /// True when the server took the step.
    func submit() async -> Bool {
        guard canSave else { return false }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        do {
            try await service.step(
                id: order.id, version: order.version, action: action,
                completion: action == .complete ? completion : nil
            )
            return true
        } catch {
            failure = PurchasingFailure(error)
            if APIError.unwrap(error)?.status == 412, let fresh = try? await service.order(id: order.id) {
                order = fresh
            }
            return false
        }
    }
}

@MainActor
@Observable
final class PackagingFormStore {
    private(set) var phase: PurchasingPhase<PackagingChoices> = .loading

    let service: any PackagingService

    init(service: any PackagingService) {
        self.service = service
    }

    func load() async {
        do {
            phase = .loaded(try await service.choices())
        } catch {
            phase = .failed(PurchasingFailure(error))
        }
    }
}
