import Foundation
import Observation

@MainActor
@Observable
final class CustomerListStore {
    private(set) var phase: PurchasingPhase<[Customer]> = .loading
    var search = ""
    /// Empty: every status.
    var status = ""

    let service: any CustomerService

    init(service: any CustomerService) {
        self.service = service
    }

    func load() async {
        do {
            let list = try await service.customers(search: search, status: status.nonEmpty)
            try Task.checkCancellation()
            phase = .loaded(list)
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}

/// The card with its parts. A part is `nil` when its read failed.
struct CustomerCard: Equatable, Sendable {
    let customer: Customer
    let points: [CustomerDeliveryPoint]?
    let prices: [CustomerProductPrice]?
    let visits: [CustomerVisitRecord]?
}

@MainActor
@Observable
final class CustomerDetailStore {
    private(set) var phase: PurchasingPhase<CustomerCard> = .loading
    /// True when the last read failed and the screen still shows an older record.
    private(set) var isStale = false

    let service: any CustomerService
    let customerID: String

    init(service: any CustomerService, customerID: String) {
        self.service = service
        self.customerID = customerID
    }

    /// Reads only the parts that the role can see. A second read that fails keeps the old data
    /// and sets `isStale`, so an open form does not close.
    func load(access: CustomerAccess) async {
        var old: CustomerCard?
        if case let .loaded(card) = phase { old = card }
        do {
            let customer = try await service.customer(id: customerID)
            isStale = false
            let service = service
            let id = customerID
            let points = await part(true, old: old?.points) { try await service.deliveryPoints(customerID: id) }
            let prices = await part(access.canSeePrices, old: old?.prices) {
                try await service.prices(customerID: id)
            }
            let visits = await part(access.seesPersonal, old: old?.visits) {
                try await service.visits(customerID: id)
            }
            if Task.isCancelled { return }
            phase = .loaded(CustomerCard(customer: customer, points: points, prices: prices, visits: visits))
        } catch {
            if Task.isCancelled { return }
            if old != nil {
                isStale = true
                return
            }
            phase = .failed(PurchasingFailure(error))
        }
    }

    private func part<Value: Sendable>(
        _ wanted: Bool,
        old: Value?,
        read: @Sendable () async throws -> Value
    ) async -> Value? {
        guard wanted else { return nil }
        do {
            return try await read()
        } catch {
            if old != nil { isStale = true }
            return old
        }
    }
}

/// A record that a form changes, as the last read gave it.
struct CustomerSavedRecord<Draft: CustomerFormDraft>: Sendable {
    let draft: Draft
    let version: Int
}

/// The writes of one form. `update` and `reread` are `nil` for a new record.
struct CustomerFormActions<Draft: CustomerFormDraft>: Sendable {
    let create: @Sendable (Draft) async throws -> Void
    var update: (@Sendable (_ saved: CustomerSavedRecord<Draft>, _ new: Draft) async throws -> Void)?
    var reread: (@Sendable () async throws -> CustomerSavedRecord<Draft>)?
}

/// One form. It stays open after a failure.
@MainActor
@Observable
final class CustomerFormStore<Draft: CustomerFormDraft> {
    var draft: Draft
    private(set) var saved: CustomerSavedRecord<Draft>?
    private(set) var isSaving = false
    private(set) var notice: String?

    private let actions: CustomerFormActions<Draft>

    init(new draft: Draft, actions: CustomerFormActions<Draft>) {
        self.draft = draft
        self.actions = actions
    }

    init(saved: CustomerSavedRecord<Draft>, actions: CustomerFormActions<Draft>) {
        draft = saved.draft
        self.saved = saved
        self.actions = actions
    }

    var canSave: Bool { draft.isComplete && !isSaving }

    /// Returns true when the server took the write. After a `412` the record is read again: the
    /// form keeps the changes of the user, and the next save uses the new version.
    func submit() async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        notice = draft.problem
        guard notice == nil else { return false }
        do {
            if let saved, let update = actions.update {
                try await update(saved, draft)
            } else {
                try await actions.create(draft)
            }
            return true
        } catch {
            let apiError = APIError.unwrap(error)
            if apiError?.status == 412 {
                await readAgain()
            } else if apiError?.code == APIError.duplicateCode {
                notice = CustomerText.text("error_duplicate")
            } else {
                notice = PurchasingFailure(error).message
            }
            return false
        }
    }

    private func readAgain() async {
        guard let old = saved, let reread = actions.reread else { return }
        do {
            let fresh = try await reread()
            draft.rebase(from: old.draft, to: fresh.draft)
            saved = fresh
            notice = CustomerText.text("error_changed")
        } catch {
            notice = PurchasingFailure(error).message
        }
    }
}

/// The record is gone from the list that a form reads again.
struct CustomerRecordGone: Error {}

extension CustomerFormStore where Draft == CustomerDraft {
    convenience init(service: any CustomerService, customer: Customer?) {
        var actions = CustomerFormActions<CustomerDraft> { try await service.createCustomer($0) }
        guard let customer else {
            self.init(new: CustomerDraft(), actions: actions)
            return
        }
        let id = customer.id
        actions.update = { saved, new in
            try await service.updateCustomer(id: id, version: saved.version, from: saved.draft, to: new)
        }
        actions.reread = {
            let fresh = try await service.customer(id: id)
            return CustomerSavedRecord(draft: CustomerDraft(fresh), version: fresh.version)
        }
        let saved = CustomerSavedRecord(draft: CustomerDraft(customer), version: customer.version)
        self.init(saved: saved, actions: actions)
    }
}

extension CustomerFormStore where Draft == DeliveryPointDraft {
    convenience init(service: any CustomerService, customerID: String, point: CustomerDeliveryPoint?) {
        var actions = CustomerFormActions<DeliveryPointDraft> {
            try await service.createPoint(customerID: customerID, draft: $0)
        }
        guard let point else {
            self.init(new: DeliveryPointDraft(), actions: actions)
            return
        }
        let id = point.id
        actions.update = { saved, new in
            try await service.updatePoint(
                customerID: customerID, id: id, version: saved.version, from: saved.draft, to: new
            )
        }
        actions.reread = {
            let points = try await service.deliveryPoints(customerID: customerID)
            guard let fresh = points.first(where: { $0.id == id }) else { throw CustomerRecordGone() }
            return CustomerSavedRecord(draft: DeliveryPointDraft(fresh), version: fresh.version)
        }
        let saved = CustomerSavedRecord(draft: DeliveryPointDraft(point), version: point.version)
        self.init(saved: saved, actions: actions)
    }
}

extension CustomerFormStore where Draft == CustomerVisitDraft {
    convenience init(
        service: any CustomerService,
        customerID: String,
        visit: CustomerVisitRecord?,
        noteOnly: Bool = false
    ) {
        var actions = CustomerFormActions<CustomerVisitDraft> {
            try await service.createVisit(customerID: customerID, draft: $0)
        }
        guard let visit else {
            self.init(new: CustomerVisitDraft(needsNote: noteOnly), actions: actions)
            return
        }
        let id = visit.id
        actions.update = { saved, new in
            try await service.updateVisit(id: id, version: saved.version, from: saved.draft, to: new)
        }
        actions.reread = {
            let visits = try await service.visits(customerID: customerID)
            guard let fresh = visits.first(where: { $0.id == id }) else { throw CustomerRecordGone() }
            return CustomerSavedRecord(draft: CustomerVisitDraft(fresh), version: fresh.version)
        }
        let saved = CustomerSavedRecord(draft: CustomerVisitDraft(visit), version: visit.version)
        self.init(saved: saved, actions: actions)
    }
}
