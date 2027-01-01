import Foundation
import Testing

@testable import Demleme

private struct FakePurchasingService: PurchasingService {
    var pricesError: APIError?
    var documentsError: APIError?
    var itemsError: APIError?
    var warehousesError: APIError?
    var hasMore = false
    var moreWarehouses = false

    func suppliers(search: String, status: String?) async throws -> PurchasingList<PurchasingSupplier> {
        PurchasingList(items: [sampleSupplier()], hasMore: hasMore)
    }
    func supplier(id: String) async throws -> PurchasingSupplier { sampleSupplier() }
    func createSupplier(_ draft: PurchasingSupplierDraft) async throws {}
    func updateSupplier(id: String, version: Int, draft: PurchasingSupplierDraft) async throws {}
    func prices(supplierID: String) async throws -> PurchasingList<PurchasingPrice> {
        if let pricesError { throw pricesError }
        return PurchasingList()
    }
    func addPrice(supplierID: String, draft: PurchasingPriceDraft) async throws {}
    func documents(supplierID: String) async throws -> [PurchasingDocument] {
        if let documentsError { throw documentsError }
        return []
    }
    func addDocument(supplierID: String, draft: PurchasingDocumentDraft) async throws {}
    func items() async throws -> PurchasingList<PurchasingItem> {
        if let itemsError { throw itemsError }
        return PurchasingList(hasMore: hasMore)
    }
    func warehouses() async throws -> PurchasingList<PurchasingWarehouse> {
        if let warehousesError { throw warehousesError }
        return PurchasingList(hasMore: moreWarehouses)
    }
    func orders(status: String?) async throws -> PurchasingList<PurchasingOrder> {
        PurchasingList(hasMore: hasMore)
    }
    func order(id: String) async throws -> PurchasingOrder { throw PurchasingServiceError.unreadableResponse }
    func createOrder(_ draft: PurchasingOrderDraft) async throws {}
    func updateOrder(id: String, version: Int, draft: PurchasingOrderDraft) async throws {}
    func decide(id: String, version: Int, approve: Bool, reason: String?) async throws {}
    func step(
        id: String,
        version: Int,
        action: PurchasingOrderAction,
        date: Date?,
        reason: String?
    ) async throws {}
}

private func sampleSupplier() -> PurchasingSupplier {
    PurchasingSupplier(
        id: "s1", version: 1, code: "TED-1", legalName: "Malt Ltd", tradeName: nil, taxNumber: nil,
        taxOffice: nil, email: nil, phone: nil, website: nil, address: nil, city: nil, country: nil,
        currency: "GBP", paymentTermDays: 30, status: "approved", notes: nil, contacts: []
    )
}

struct PurchasingListTests {
    @Test("A list stops at the page limit and tells that there are more records")
    func pageLimit() async throws {
        let list = try await PurchasingList<String>.collect { _ in
            PurchasingPage(items: ["a"], nextCursor: "next")
        }
        #expect(list.items.count == PurchasingList<String>.maxPages)
        #expect(list.hasMore)
    }

    @Test("A list that ends has no more records")
    func listEnd() async throws {
        let list = try await PurchasingList<String>.collect { cursor in
            PurchasingPage(items: [cursor ?? "first"], nextCursor: cursor == nil ? "second" : nil)
        }
        #expect(list.items == ["first", "second"])
        #expect(!list.hasMore)
    }

    @Test("A read of all pages does not stop at the page limit")
    func allPages() async throws {
        let last = PurchasingList<String>.maxPages + 2
        let items = try await PurchasingList<String>.collectAll { cursor in
            let page = cursor.flatMap { Int($0) } ?? 1
            return PurchasingPage(items: ["a\(page)"], nextCursor: page < last ? String(page + 1) : nil)
        }
        #expect(items.count == last)
        #expect(items.last == "a\(last)")
    }

    @Test("A read of all pages fails when a cursor comes again")
    func repeatedCursor() async {
        await #expect(throws: PurchasingServiceError.unreadableResponse) {
            _ = try await PurchasingList<String>.collectAll { _ in
                PurchasingPage(items: ["a"], nextCursor: "next")
            }
        }
    }

    @Test("The list screens keep the more-records mark")
    @MainActor
    func storesKeepMore() async {
        let suppliers = SupplierListStore(service: FakePurchasingService(hasMore: true))
        await suppliers.load()
        let orders = PurchaseOrderListStore(service: FakePurchasingService(hasMore: true))
        await orders.load()
        let form = PurchaseOrderFormStore(service: FakePurchasingService(hasMore: true))
        await form.load()
        guard case let .loaded(supplierList) = suppliers.phase,
              case let .loaded(orderList) = orders.phase,
              case let .loaded(choices) = form.phase else {
            Issue.record("not loaded")
            return
        }
        #expect(supplierList.hasMore)
        #expect(orderList.hasMore)
        #expect(choices.hasMore)
    }

    @Test("The supplier card shows why prices and documents did not load")
    @MainActor
    func cardKeepsFailures() async {
        let service = FakePurchasingService(
            pricesError: .unexpected(status: 403), documentsError: .unexpected(status: 0)
        )
        let store = SupplierDetailStore(service: service, supplierID: "s1")
        await store.load()
        guard case let .loaded(record) = store.phase else {
            Issue.record("not loaded")
            return
        }
        #expect(record.pricesFailure == .permission)
        #expect(record.documentsFailure != nil)
    }

    @Test("The supplier card shows why the items did not load")
    @MainActor
    func cardKeepsItemFailure() async {
        let service = FakePurchasingService(itemsError: .unexpected(status: 403))
        let store = SupplierDetailStore(service: service, supplierID: "s1")
        await store.load()
        guard case let .loaded(record) = store.phase else {
            Issue.record("not loaded")
            return
        }
        #expect(record.itemsFailure == .permission)
        #expect(record.pricesFailure == nil)
    }

    @Test("The order form shows why warehouses and items did not load, and a retry clears it")
    @MainActor
    func formKeepsFailures() async {
        for service in [
            FakePurchasingService(warehousesError: .unexpected(status: 403)),
            FakePurchasingService(itemsError: .unexpected(status: 403)),
        ] {
            let store = PurchaseOrderFormStore(service: service)
            await store.load()
            guard case let .loaded(choices) = store.phase else {
                Issue.record("not loaded")
                return
            }
            #expect(choices.loadFailure == .permission)
            #expect(choices.suppliers.count == 1)
        }
        let store = PurchaseOrderFormStore(service: FakePurchasingService())
        await store.load()
        guard case let .loaded(choices) = store.phase else {
            Issue.record("not loaded")
            return
        }
        #expect(choices.loadFailure == nil)
    }

    @Test("The order form tells that there are more warehouses")
    @MainActor
    func formKeepsMoreWarehouses() async {
        let store = PurchaseOrderFormStore(service: FakePurchasingService(moreWarehouses: true))
        await store.load()
        guard case let .loaded(choices) = store.phase else {
            Issue.record("not loaded")
            return
        }
        #expect(choices.hasMore)
    }

    @Test("An unknown item does not show its id")
    func unknownItemName() {
        let record = SupplierRecord(supplier: sampleSupplier())
        #expect(record.itemName("0b9c") == PurchasingText.text("item_unknown"))
        #expect(!record.itemName("0b9c").contains("0b9c"))
    }

    @Test("A cleared payment term clears the value of the supplier")
    func clearedPaymentTerm() {
        var draft = PurchasingSupplierDraft(sampleSupplier())
        #expect(draft.mergePatch["payment_term_days"] as? Int == 30)
        draft.paymentTermDays = " "
        #expect(draft.mergePatch["payment_term_days"] is NSNull)
    }

    @Test("A cleared exchange rate clears the value of the order")
    func clearedExchangeRate() {
        var draft = PurchasingOrderDraft()
        draft.exchangeRate = "2"
        #expect(draft.mergePatch["exchange_rate"] as? Double == 2)
        draft.exchangeRate = ""
        #expect(draft.mergePatch["exchange_rate"] is NSNull)
    }
}
