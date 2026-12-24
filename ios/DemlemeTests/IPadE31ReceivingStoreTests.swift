@testable import Demleme
import XCTest

private enum Fixtures {
    static let lots = IPadScreenSection(
        title: "lots",
        records: [
            IPadScreenRecord(
                id: "lot-1",
                title: "LOT-1",
                summary: nil,
                fields: [IPadRecordField(label: "quantity", value: "20")]
            )
        ]
    )

    static let totals = IPadScreenSection(
        title: "totals",
        records: [
            IPadScreenRecord(
                id: "total-1",
                title: "Pale malt",
                summary: nil,
                fields: [IPadRecordField(label: "quantity", value: "20")]
            )
        ]
    )

    static let detail = IPadScreenSection(
        title: "lot detail",
        records: [
            IPadScreenRecord(
                id: "lot-1",
                title: "LOT-1",
                summary: nil,
                fields: [IPadRecordField(label: "quantity", value: "20")]
            )
        ]
    )

    static let written = IPadScreenSection(
        title: "written",
        records: [
            IPadScreenRecord(
                id: "lot-2",
                title: "LOT-2",
                summary: nil,
                fields: [IPadRecordField(label: "quantity", value: "5")]
            )
        ]
    )
}

private final class StubReceivingService: IPadE31ReceivingService, @unchecked Sendable {
    var lotsResult: Result<IPadScreenSection, Error> = .success(Fixtures.lots)
    var totalsResult: Result<IPadScreenSection, Error> = .success(Fixtures.totals)
    var lotResult: Result<IPadScreenSection, Error> = .success(Fixtures.detail)
    var receiveResult: Result<IPadScreenSection, Error> = .success(Fixtures.written)
    var updateResult: Result<IPadScreenSection, Error> = .success(Fixtures.written)
    var moveResult: Result<IPadScreenSection, Error> = .success(Fixtures.written)

    private(set) var lotsCalls = 0
    private(set) var totalsCalls = 0
    private(set) var lotCalls: [String] = []
    private(set) var receiveCalls: [ReceivingDraft] = []
    private(set) var updateCalls: [LotUpdateDraft] = []
    private(set) var moveCalls: [StockMoveDraft] = []
    private(set) var receiveKeys: [String] = []
    private(set) var moveKeys: [String] = []

    func lots() async throws -> IPadScreenSection {
        lotsCalls += 1
        return try lotsResult.get()
    }

    func totals() async throws -> IPadScreenSection {
        totalsCalls += 1
        return try totalsResult.get()
    }

    func lot(_ lotID: String) async throws -> IPadScreenSection {
        lotCalls.append(lotID)
        return try lotResult.get()
    }

    func receive(_ draft: ReceivingDraft, idempotencyKey: String) async throws -> IPadScreenSection {
        receiveCalls.append(draft)
        receiveKeys.append(idempotencyKey)
        return try receiveResult.get()
    }

    func updateLot(_ draft: LotUpdateDraft) async throws -> IPadScreenSection {
        updateCalls.append(draft)
        return try updateResult.get()
    }

    func move(_ draft: StockMoveDraft, idempotencyKey: String) async throws -> IPadScreenSection {
        moveCalls.append(draft)
        moveKeys.append(idempotencyKey)
        return try moveResult.get()
    }
}

@MainActor
final class IPadE31ReceivingStoreTests: XCTestCase {
    private func readySnapshot(_ store: IPadE31ReceivingStore) -> IPadScreenSnapshot? {
        guard case let .ready(snapshot) = store.phase else {
            XCTFail("Expected a ready phase")
            return nil
        }
        return snapshot
    }

    func testStockTotalsLoadsServerTotals() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)

        await store.load()

        XCTAssertEqual(service.totalsCalls, 1)
        let snapshot = readySnapshot(store)
        XCTAssertEqual(snapshot?.sections.first?.title, Fixtures.totals.title)
    }

    func testStockLotListLoadsServerLots() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)

        await store.load()

        XCTAssertEqual(service.lotsCalls, 1)
        let snapshot = readySnapshot(store)
        XCTAssertEqual(snapshot?.sections.count, 2)
        XCTAssertEqual(snapshot?.sections.last?.title, Fixtures.lots.title)
    }

    func testStockLotGetOpensTheDetail() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)
        await store.load()

        await store.open(lotID: "lot-1", title: "LOT-1")

        XCTAssertEqual(service.lotCalls, ["lot-1"])
        guard case let .detail(snapshot, lotID, title) = store.phase else {
            return XCTFail("Expected a detail phase")
        }
        XCTAssertEqual(lotID, "lot-1")
        XCTAssertEqual(title, "LOT-1")
        XCTAssertEqual(snapshot.sections.first?.title, Fixtures.detail.title)
    }

    func testStockReceiveSendsTheDraftAndReloads() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)
        await store.load()
        let draft = ReceivingDraft(
            ingredientID: "00000000-0000-0000-0000-000000000001",
            quantity: 5,
            lotCode: "LOT-2",
            unit: "kg"
        )

        await store.receive(draft)

        XCTAssertEqual(service.receiveCalls, [draft])
        XCTAssertEqual(service.totalsCalls, 2)
        XCTAssertEqual(service.lotsCalls, 2)
        XCTAssertNotNil(readySnapshot(store))
        XCTAssertFalse(store.isSubmitting)
    }

    func testStockLotUpdateSendsTheDraftAndReloads() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)
        await store.load()
        let draft = LotUpdateDraft(lotID: "lot-1", note: "new label")

        await store.updateLot(draft)

        XCTAssertEqual(service.updateCalls, [draft])
        XCTAssertEqual(service.lotsCalls, 2)
        XCTAssertNotNil(readySnapshot(store))
        XCTAssertFalse(store.isSubmitting)
    }

    func testStockMoveSendsTheDraftAndReloads() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)
        await store.load()
        let draft = StockMoveDraft(lotID: "lot-1", countedQuantity: 18, reason: "month-end")

        await store.move(draft)

        XCTAssertEqual(service.moveCalls, [draft])
        XCTAssertEqual(service.lotsCalls, 2)
        XCTAssertNotNil(readySnapshot(store))
        XCTAssertFalse(store.isSubmitting)
    }

    func testRetryOfTheSameDraftSendsTheSameKey() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)
        service.receiveResult = .failure(IPadE31ReceivingServiceError.unreadableResponse)
        service.moveResult = .failure(IPadE31ReceivingServiceError.unreadableResponse)
        let receipt = ReceivingDraft(ingredientID: "g-1", quantity: 5, lotCode: "LOT-2", unit: "kg")
        let count = StockMoveDraft(lotID: "lot-1", countedQuantity: 18, reason: "month-end")

        let first = await store.receive(receipt)
        await store.receive(receipt)
        await store.receive(ReceivingDraft(ingredientID: "g-1", quantity: 6, lotCode: "LOT-2", unit: "kg"))
        await store.move(count)
        await store.move(count)

        XCTAssertFalse(first)
        XCTAssertNotNil(store.writeFailureMessage)
        XCTAssertEqual(service.receiveKeys[0], service.receiveKeys[1])
        XCTAssertNotEqual(service.receiveKeys[1], service.receiveKeys[2])
        XCTAssertEqual(service.moveKeys[0], service.moveKeys[1])
    }

    func testStockReceiveFailureShowsTheFailurePhase() async {
        let service = StubReceivingService()
        let store = IPadE31ReceivingStore(service: service)
        await store.load()
        service.receiveResult = .failure(
            IPadE31ReceivingServiceError.unreadableResponse
        )

        await store.receive(
            ReceivingDraft(
                ingredientID: "00000000-0000-0000-0000-000000000001",
                quantity: 1,
                lotCode: "LOT-3",
                unit: "kg"
            )
        )

        guard case .failed = store.phase else {
            return XCTFail("Expected a failed phase")
        }
        XCTAssertEqual(service.lotsCalls, 1)
        XCTAssertFalse(store.isSubmitting)
    }
}
