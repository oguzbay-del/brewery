@testable import Demleme
import Foundation
import Testing

private func problem(_ status: Int) -> APIError {
    .problem(code: "x", status: status, requestId: "req-1", title: nil)
}

private func makeLot(_ status: String, version: Int = 1) -> FinishedLot {
    FinishedLot(
        id: "lot-1", lotCode: "B-1", packagedAt: "2026-12-01T10:00:00Z", quantity: 4,
        status: status, version: version
    )
}

private actor FakeFinishedStock: FinishedStockService {
    var current = makeLot("quarantine")
    var writeError: (any Error)?
    private(set) var reads = 0
    private(set) var versions: [Int] = []
    private(set) var adjustments: [Int] = []
    private(set) var productFilters: [String?] = []
    private(set) var creates: [FinishedLotCreateDraft] = []
    private(set) var edits: [FinishedLotEditor] = []

    func fail(with error: any Error, then next: FinishedLot) {
        writeError = error
        current = next
    }

    func stock() async throws -> [FinishedStockRow] { [] }
    func lots(status _: String?, productID: String?) async throws -> [FinishedLot] {
        productFilters.append(productID)
        return [current]
    }

    func products() async throws -> [FinishedProduct] {
        [
            FinishedProduct(id: "p-1", code: "A", name: "Ale", packageTypeId: "t", barcode: "0012345678905"),
            FinishedProduct(id: "p-2", code: "B", name: "Old", packageTypeId: "t", active: false),
        ]
    }

    func createLot(_ draft: FinishedLotCreateDraft) async throws {
        creates.append(draft)
        try failOnce()
    }

    func updateLot(id _: String, editor: FinishedLotEditor) async throws {
        edits.append(editor)
        try failOnce()
    }

    private func failOnce() throws {
        if let error = writeError {
            writeError = nil
            throw error
        }
    }

    func lot(id _: String) async throws -> FinishedLotDetail {
        reads += 1
        return FinishedLotDetail(lot: current)
    }

    func warehouseNames() async -> [String: String] { [:] }

    func changeStatus(id _: String, version: Int, status _: String, reason _: String?) async throws {
        versions.append(version)
        try failOnce()
    }

    func adjust(id _: String, quantity: Int, reason _: String) async throws {
        adjustments.append(quantity)
    }
}

private let adjusted = """
{"id":"lot-1","packaging_run_line_id":"l-1","lot_code":"B-1","packaged_at":"2026-12-01T10:00:00Z",\
"quantity":2,"status":"quarantine","version":2,"movements":[],"containers":[]}
"""

@MainActor
struct FinishedLotStoreTests {
    @Test func aReopenedAdjustmentKeepsItsKeyUntilASuccess() async throws {
        let lost = QueuedTransport.Reply(
            status: 500,
            body: #"{"code":"internal","status":500,"title":"Error","request_id":"req-1"}"#
        )
        let done = QueuedTransport.Reply(body: adjusted)
        let transport = QueuedTransport([QueuedTransport.session(mode: "business"), lost, done, done])
        let service = LiveFinishedStockService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
        // The third correction follows a success, so it is a new one.
        await #expect(throws: (any Error).self) {
            try await service.adjust(id: "lot-1", quantity: -2, reason: "count")
        }
        try await service.adjust(id: "lot-1", quantity: -2, reason: "count")
        try await service.adjust(id: "lot-1", quantity: -2, reason: "count")

        let sent = await transport.requests.filter { $0.method == "POST" }
        try #require(sent.count == 3)
        #expect(sent[0].idempotencyKey != nil)
        #expect(sent[0].idempotencyKey == sent[1].idempotencyKey)
        #expect(sent[1].idempotencyKey != sent[2].idempotencyKey)
    }

    @Test func afterAStaleVersionTheLotIsReadAgainAndTheNextTryUsesTheNewOne() async {
        let service = FakeFinishedStock()
        let store = FinishedLotStore(service: service, lotID: "lot-1")
        await store.load()
        await service.fail(with: problem(412), then: makeLot("quarantine", version: 2))
        let first = await store.changeStatus(to: "blocked", reason: "dent")
        #expect(!first)
        #expect(store.notice != nil)
        let second = await store.changeStatus(to: "blocked", reason: "dent")
        #expect(second)
        #expect(store.notice == nil)
        #expect(await service.versions == [1, 2])
    }

    @Test func anIncompleteAdjustmentIsNotSent() async {
        let service = FakeFinishedStock()
        let store = FinishedLotStore(service: service, lotID: "lot-1")
        let sent = await store.adjust(FinishedAdjustmentDraft(quantity: "0", reason: "count"))
        #expect(!sent)
        #expect(await service.adjustments.isEmpty)
        let ok = await store.adjust(FinishedAdjustmentDraft(quantity: " -2 ", reason: "count"))
        #expect(ok)
        #expect(await service.adjustments == [-2])
    }

    @Test func theStepsFollowTheStatusAndThePermissions() {
        typealias Code = FinishedLotStatusCode
        #expect(Code.steps(from: "quarantine", canManage: false, canRelease: true) == ["sellable", "blocked"])
        #expect(Code.steps(from: "sellable", canManage: true, canRelease: false) == ["blocked"])
        #expect(Code.steps(from: "blocked", canManage: true, canRelease: false) == ["destroyed"])
        #expect(Code.steps(from: "destroyed", canManage: true, canRelease: true).isEmpty)
        #expect(Code.steps(from: "quarantine", canManage: false, canRelease: false).isEmpty)
    }

    @Test func theLotFieldsAreAtTheTopLevelOfTheDetail() throws {
        let body = """
        {"id":"lot-1","packaging_run_line_id":"l","lot_code":"B-1","packaged_at":"2026-12-01T10:00:00Z",
         "quantity":4,"status":"quarantine","version":2,"movements":[],
         "containers":[{"id":"c","serial_number":"K-001","status":"filled"}]}
        """
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        let detail = try decoder.decode(FinishedLotDetail.self, from: Data(body.utf8))
        #expect(detail.lot.lotCode == "B-1")
        #expect(detail.containers.map(\.serialNumber) == ["K-001"])
    }
}

private func storedLot(notes: String?, warehouse: String?, version: Int) -> FinishedLot {
    FinishedLot(
        id: "lot-1", lotCode: "B-1", packagedAt: "2026-12-01T10:00:00Z", expiresOn: "2027-03-01",
        warehouseId: warehouse, quantity: 4, status: "quarantine", notes: notes, version: version
    )
}

private let lineID = "0192f1c0-7a3b-7000-8000-00000000000f"

@MainActor
struct FinishedLotWriteTests {
    @Test func aCreateKeepsItsKeyUntilASuccessOrAFinalRefusal() async throws {
        let lost = QueuedTransport.Reply(
            status: 500,
            body: #"{"code":"internal","status":500,"title":"Error","request_id":"req-1"}"#
        )
        let done = QueuedTransport.Reply(status: 201, body: adjusted)
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"), lost, done, QueuedTransport.problem(422), done,
        ])
        let service = LiveFinishedStockService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
        let draft = FinishedLotCreateDraft(lineID: lineID, productID: "p-1")
        await #expect(throws: (any Error).self) { try await service.createLot(draft) }
        try await service.createLot(draft)
        await #expect(throws: (any Error).self) { try await service.createLot(draft) }
        try await service.createLot(draft)

        let sent = await transport.requests.filter { $0.method == "POST" }
        try #require(sent.count == 4)
        #expect(sent[0].idempotencyKey != nil)
        #expect(sent[0].idempotencyKey == sent[1].idempotencyKey)
        #expect(sent[1].idempotencyKey != sent[2].idempotencyKey)
        #expect(sent[2].idempotencyKey != sent[3].idempotencyKey)
    }

    @Test func aPatchHasTheChangedFieldsAndTheVersion() async throws {
        let transport = QueuedTransport([QueuedTransport.session(mode: "business"), .init(body: adjusted)])
        let service = LiveFinishedStockService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
        var editor = FinishedLotEditor(lot: storedLot(notes: "a", warehouse: "w-1", version: 3))
        editor.fields.notes = ""
        try await service.updateLot(id: "lot-1", editor: editor)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PATCH")
        #expect(sent.ifMatch == "\"3\"")
        let body = try sent.json()
        #expect(Array(body.keys) == ["notes"])
        #expect(body["notes"] is NSNull)
    }

    @Test func aNewReadKeepsTheFieldsOfTheUserOnly() {
        var editor = FinishedLotEditor(lot: storedLot(notes: "a", warehouse: "w-1", version: 1))
        editor.fields.notes = "mine"
        editor.rebase(onto: storedLot(notes: "theirs", warehouse: "w-2", version: 2))
        #expect(editor.fields.notes == "mine")
        #expect(editor.fields.warehouseID == "w-2")
        #expect(editor.fields.expiresOn == "2027-03-01")
        #expect(editor.version == 2)
        #expect(Array(editor.patch.keys) == ["notes"])
    }

    @Test func afterAStaleEditTheLotIsReadAgain() async {
        let service = FakeFinishedStock()
        let store = FinishedLotStore(service: service, lotID: "lot-1")
        await store.load()
        await service.fail(with: problem(412), then: makeLot("quarantine", version: 2))
        var editor = FinishedLotEditor(lot: makeLot("quarantine"))
        editor.fields.notes = "mine"
        #expect(await !store.update(editor))
        #expect(store.notice != nil)
        #expect(await service.reads == 2)
        editor.rebase(onto: makeLot("quarantine", version: 2))
        #expect(await store.update(editor))
        #expect(await service.edits.map(\.version) == [1, 2])
    }

    @Test func anIncompleteCreateIsNotSentAndARefusalHasANotice() async {
        let service = FakeFinishedStock()
        let store = FinishedStockStore(service: service)
        #expect(await !store.create(FinishedLotCreateDraft(lineID: "x", productID: "p-1")))
        #expect(await service.creates.isEmpty)
        await service.fail(with: problem(409), then: makeLot("quarantine"))
        let draft = FinishedLotCreateDraft(lineID: lineID, productID: "p-1")
        #expect(await !store.create(draft))
        #expect(store.notice == FinishedStockText.createRefused)
        #expect(await store.create(draft))
        #expect(store.notice == nil)
    }

    @Test func aBarcodeFiltersTheLotsAndTheFormOffersActiveCards() async {
        let service = FakeFinishedStock()
        let store = FinishedStockStore(service: service)
        await store.showLots(barcode: "999")
        #expect(store.notice == FinishedStockText.barcodeNoProduct)
        await store.showLots(barcode: "012345678905")
        #expect(store.productFilter?.id == "p-1")
        await store.load()
        #expect(await service.productFilters == ["p-1"])
        await store.loadChoices()
        #expect(store.products?.map(\.id) == ["p-1"])
    }
}
