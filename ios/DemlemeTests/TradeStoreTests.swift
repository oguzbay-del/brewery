@testable import Demleme
import Foundation
import Testing

private func warehouse(_ code: String) -> Warehouse {
    Warehouse(id: UUID().uuidString, code: code, name: "Depot \(code)")
}

@MainActor
private final class FakeLoader {
    var pages: [TradePage<Warehouse>]
    var error: (any Error)?
    private(set) var queries: [TradeQuery] = []

    init(_ pages: [TradePage<Warehouse>] = []) {
        self.pages = pages
    }

    func load(_ query: TradeQuery) async throws -> TradePage<Warehouse> {
        queries.append(query)
        if let error { throw error }
        return pages.isEmpty ? TradePage(items: []) : pages.removeFirst()
    }

    func store() -> TradeListStore<Warehouse> {
        TradeListStore { try await self.load($0) }
    }
}

private func problem(_ status: Int) -> APIError {
    .problem(code: "x", status: status, requestId: "req-1", title: nil)
}

@MainActor
struct TradeListStoreTests {
    @Test func loadSendsTheTrimmedSearchAndTheFilter() async {
        let loader = FakeLoader([TradePage(items: [warehouse("A")])])
        let store = loader.store()
        store.search = "  malt "
        await store.load()
        #expect(store.phase == .ready)
        #expect(loader.queries == [TradeQuery(search: "malt", active: true)])
    }

    @Test func anEmptyPageIsTheEmptyState() async {
        let loader = FakeLoader()
        let store = loader.store()
        store.activeOnly = false
        await store.load()
        #expect(store.phase == .empty)
        #expect(loader.queries == [TradeQuery()])
    }

    @Test func forbiddenIsThePermissionStateAndOtherErrorsKeepTheRequestID() async {
        let loader = FakeLoader()
        let store = loader.store()
        loader.error = problem(403)
        await store.load()
        #expect(store.phase == .failed(.permission))
        loader.error = problem(500)
        await store.load()
        #expect(store.phase == .failed(.other(requestID: "req-1")))
    }

    @Test func loadMoreAppendsWithTheCursor() async {
        let loader = FakeLoader([
            TradePage(items: [warehouse("A")], nextCursor: "c1"),
            TradePage(items: [warehouse("B")]),
        ])
        let store = loader.store()
        await store.load()
        await store.loadMore()
        #expect(store.records.map(\.code) == ["A", "B"])
        #expect(store.nextCursor == nil)
        #expect(loader.queries.last?.cursor == "c1")
    }

    @Test func aFailedWriteKeepsTheListAndSetsANotice() async {
        let loader = FakeLoader([TradePage(items: [warehouse("A")])])
        let store = loader.store()
        await store.load()
        let done = await store.write { throw problem(422) }
        #expect(!done)
        #expect(store.notice != nil)
        #expect(store.records.count == 1)
        #expect(loader.queries.count == 1)
    }

    @Test func aStaleWriteReadsTheListAgainAndKeepsTheNotice() async {
        let loader = FakeLoader([TradePage(items: [warehouse("A")]), TradePage(items: [warehouse("B")])])
        let store = loader.store()
        await store.load()
        let done = await store.write { throw problem(412) }
        #expect(!done)
        #expect(store.notice != nil)
        #expect(store.records.map(\.code) == ["B"])
        #expect(loader.queries.count == 2)
    }

    @Test func aSuccessfulWriteReadsTheListAgain() async {
        let loader = FakeLoader([TradePage(items: []), TradePage(items: [warehouse("A")])])
        let store = loader.store()
        await store.load()
        let done = await store.write {}
        #expect(done)
        #expect(store.phase == .ready)
    }
}

struct TradeDraftTests {
    private let english = Locale(identifier: "en_US")
    private let turkish = Locale(identifier: "tr_TR")

    @Test func aNewItemNeedsCodeNameAndBaseUnit() {
        #expect(throws: TradeInvalid(issues: [.required(.code), .required(.name), .required(.baseUnit)])) {
            try PurchaseItemDraft().newRecord(locale: english)
        }
    }

    @Test func aNewItemReadsTheLocalDecimalMark() throws {
        var draft = PurchaseItemDraft()
        draft.code = " M1 "
        draft.name = "Pilsner malt"
        draft.baseUnit = "kg"
        draft.minStock = "12,5"
        let new = try draft.newRecord(locale: turkish)
        #expect(new.code == "M1")
        #expect(new.minStock == 12.5)
        #expect(new.category == nil)
    }

    @Test func aPatchCarriesOnlyTheChanges() throws {
        let item = PurchaseItem(
            id: "i1", code: "M1", name: "Malt", category: "malt", baseUnit: "kg", minStock: 100
        )
        var draft = PurchaseItemDraft(item, locale: english)
        #expect(try draft.patch(of: item, locale: english) == PurchaseItemPatch())
        draft.category = ""
        draft.minStock = "200"
        #expect(try draft.patch(of: item, locale: english) == PurchaseItemPatch(category: "", minStock: 200))
    }

    @Test func anEmptyReorderLevelIsZero() throws {
        let item = PurchaseItem(id: "i1", code: "M1", name: "Malt", baseUnit: "kg", minStock: 1)
        var draft = PurchaseItemDraft(item, locale: english)
        draft.minStock = ""
        #expect(try draft.patch(of: item, locale: english) == PurchaseItemPatch(minStock: 0))
    }

    @Test func aClearedTextIsNullInThePatchBody() {
        let fields = PurchaseItemPatch(name: "Malt", category: "").fields
        #expect(fields["name"] as? String == "Malt")
        #expect(fields["category"] is NSNull)
        #expect(fields.count == 2)
    }

    @Test func aProductDepositCanBeCleared() throws {
        let product = FinishedProduct(
            id: "i1", code: "P1", name: "Lager", packageTypeId: "p1",
            shelfLifeDays: 90, depositAmount: 30, depositCurrency: "GBP"
        )
        var draft = FinishedProductDraft(product, locale: english)
        draft.shelfLife = ""
        draft.deposit = ""
        #expect(throws: TradeInvalid(issues: [.depositPair])) {
            try draft.patch(of: product, locale: english)
        }
        draft.currency = ""
        let fields = try draft.patch(of: product, locale: english).fields
        #expect(fields["shelf_life_days"] is NSNull)
        #expect(fields["deposit_amount"] is NSNull)
        #expect(fields["deposit_currency"] is NSNull)
    }

    @Test func aNewProductNeedsAPackageType() {
        var draft = FinishedProductDraft()
        draft.name = "Lager"
        #expect(throws: TradeInvalid(issues: [.required(.packageType)])) {
            try draft.newRecord(code: "P1", packageTypeID: "", locale: english)
        }
    }

    @Test func aWarehousePatchMovesTheDefault() throws {
        let depot = warehouse("A")
        var draft = WarehouseDraft(depot)
        draft.isDefault = true
        #expect(try draft.patch(of: depot) == WarehousePatch(isDefault: true))
    }

    @Test func aProductPatchChecksShelfLifeAndCurrency() throws {
        let product = FinishedProduct(id: "i1", code: "P1", name: "Lager", packageTypeId: "p1")
        var draft = FinishedProductDraft(product, locale: english)
        draft.shelfLife = "-1"
        draft.currency = "eu"
        #expect(throws: TradeInvalid(issues: [.notNegative(.shelfLife), .currency])) {
            try draft.patch(of: product, locale: english)
        }
        draft.shelfLife = "90"
        draft.currency = "eur"
        draft.deposit = "5"
        #expect(try draft.patch(of: product, locale: english)
            == FinishedProductPatch(shelfLifeDays: 90, depositAmount: 5, depositCurrency: "EUR"))
    }
}

struct TradeLinkAndUnitDraftTests {
    private let english = Locale(identifier: "en_US")

    private func item() -> PurchaseItem {
        PurchaseItem(
            id: "i1", code: "M1", name: "Malt", baseUnit: "kg", minStock: 0, ingredientId: "g1",
            units: [TradeUnit(unit: "bag", factor: 25, isPurchaseDefault: true)]
        )
    }

    @Test func aNewItemSendsTheConversionsAndTheIngredient() throws {
        var draft = PurchaseItemDraft()
        draft.code = "M1"
        draft.name = "Malt"
        draft.baseUnit = "kg"
        draft.ingredientID = "g1"
        draft.units = [TradeUnitRow(unit: " bag ", factor: "25", isPurchaseDefault: true), TradeUnitRow()]
        let new = try draft.newRecord(locale: english)
        #expect(new.ingredientID == "g1")
        #expect(new.units == [TradeUnit(unit: "bag", factor: 25, isPurchaseDefault: true)])
    }

    @Test func aConversionNeedsAUnitAFactorAboveZeroAndAUniqueUnit() {
        let stored = item()
        var draft = PurchaseItemDraft(stored, locale: english)
        draft.units = [TradeUnitRow(unit: "", factor: "2"), TradeUnitRow(unit: "KG", factor: "0")]
        #expect(throws: TradeInvalid(issues: [.required(.unit), .duplicateUnit, .factor])) {
            try draft.patch(of: stored, locale: english)
        }
    }

    @Test func anUnchangedCardSendsNoLinkAndNoConversions() throws {
        let stored = item()
        #expect(try PurchaseItemDraft(stored, locale: english).patch(of: stored, locale: english)
            == PurchaseItemPatch())
    }

    @Test func aRemovedLinkIsNullAndRemovedConversionsAreAnEmptyList() throws {
        let stored = item()
        var draft = PurchaseItemDraft(stored, locale: english)
        draft.ingredientID = ""
        draft.units = []
        let fields = try draft.patch(of: stored, locale: english).fields
        #expect(fields["ingredient_id"] is NSNull)
        #expect((fields["units"] as? [[String: Any]])?.isEmpty == true)
    }

    @Test func onlyOneUnitIsThePurchaseDefault() {
        var draft = PurchaseItemDraft(item(), locale: english)
        draft.units.append(TradeUnitRow(unit: "pallet", factor: "1000"))
        draft.setPurchaseDefault(draft.units[1].id, true)
        #expect(draft.units.map(\.isPurchaseDefault) == [false, true])
    }

    @Test func theRecipeLinkOfAProductChangesAndClears() throws {
        let product = FinishedProduct(id: "i1", code: "P1", name: "Lager", recipeId: "r1", packageTypeId: "p1")
        var draft = FinishedProductDraft(product, locale: english)
        #expect(try draft.patch(of: product, locale: english) == FinishedProductPatch())
        draft.recipeID = "r2"
        #expect(try draft.patch(of: product, locale: english).fields["recipe_id"] as? String == "r2")
        draft.recipeID = ""
        #expect(try draft.patch(of: product, locale: english).fields["recipe_id"] is NSNull)
        draft.recipeID = "r3"
        #expect(try draft.newRecord(code: "P2", packageTypeID: "p1", locale: english).recipeID == "r3")
    }
}

@MainActor
private final class SearchLog {
    var searches: [String?] = []
}

@MainActor
struct TradeLinkSearchTests {
    @Test func theSearchIsTrimmedAndAFurtherPageIsShown() async {
        let log = SearchLog()
        let store = TradeLinkSearch { search in
            log.searches.append(search)
            return TradePage(items: [TradeLinkOption(id: "g1", name: "Pale malt")], nextCursor: "c1")
        }
        store.search = " pale "
        await store.load()
        #expect(log.searches == ["pale"])
        #expect(store.options.map(\.id) == ["g1"])
        #expect(store.hasMore)
        #expect(!store.isLoading)
    }

    @Test func aForbiddenReadIsAPermissionFailure() async {
        let store = TradeLinkSearch { _ in throw problem(403) }
        await store.load()
        #expect(store.failure == .permission)
        #expect(store.options.isEmpty)
    }
}
