@testable import Demleme
import Foundation
import HTTPTypes
import Testing

@MainActor
struct ScanShortActionTests {
    private static let lotID = "0192f1c0-7a3b-7000-8000-0000000000f1"
    private static let movement = """
    {"movement":{"id":"0192f1c0-7a3b-7000-8000-000000000201","lot_id":"0192f1c0-7a3b-7000-8000-0000000000f1",\
    "kind":"consume","quantity":-2,"occurred_at":"2026-11-20T10:00:00Z","created_at":"2026-11-20T10:00:00Z"},\
    "lot":{"id":"0192f1c0-7a3b-7000-8000-0000000000f1","ingredient_id":"0192f1c0-7a3b-7000-8000-0000000000f2",\
    "ingredient_name":"Pilsner","ingredient_kind":"fermentable","lot_code":"L-1","unit":"kg","quantity":3,\
    "created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z","version":3},"warnings":[]}
    """

    private func store(_ transport: DailyTransport) -> StockShoppingStore {
        let services = DailyTransport.services(transport)
        return StockShoppingStore(
            service: LiveStockShoppingService(api: services.api, workspace: services.workspace)
        )
    }

    private var consume: StockWrite { .consume(lotID: Self.lotID, quantity: 2, reason: "brew") }

    private func keys(_ transport: DailyTransport) async throws -> [String?] {
        let header = try #require(HTTPField.Name("Idempotency-Key"))
        return await transport.requests("stock_move").map { $0.headers[header] }
    }

    @Test("A deduction sends a consume movement to the lot")
    func consumeRequest() async throws {
        let transport = DailyTransport(["stock_move": (201, Self.movement)])
        let model = store(transport)

        let saved = await model.send(consume)

        #expect(saved)
        let request = try #require(await transport.requests("stock_move").first)
        #expect(request.path.hasSuffix("/stock/lots/\(Self.lotID)/movements"))
        #expect(request.body.contains("\"kind\":\"consume\""))
        #expect(request.body.contains("\"quantity\":2"))
        #expect(!request.body.contains("counted_quantity"))
        let sentKeys = try await keys(transport)
        #expect(sentKeys.first ?? nil != nil)
        #expect(!model.isUnanswered(consume))
    }

    @Test("A refused deduction shows the message and is not kept", arguments: [
        (403, "daily.denied"), (409, "daily.stale"), (412, "daily.stale"),
    ])
    func refused(status: Int, key: String) async {
        let model = store(DailyTransport(["stock_move": (status, "{}")]))

        let saved = await model.send(consume)

        #expect(!saved)
        #expect(model.failureMessage == UiText.text(key))
        #expect(!model.isUnanswered(consume))
    }

    @Test("A lost answer keeps the key; the user chooses a retry or a new movement")
    func lostAnswer() async throws {
        let transport = DailyTransport(["stock_move": (0, "")])
        let model = store(transport)

        await model.send(consume)
        #expect(model.failureMessage == UiText.text("daily.no_answer"))
        model.startDraft()
        #expect(model.isUnanswered(consume))
        await model.send(consume, repeating: .retry)
        await model.send(consume, repeating: .newMovement)

        let sent = try await keys(transport)
        #expect(sent.count == 3)
        #expect(sent[0] != nil)
        #expect(sent[0] == sent[1])
        #expect(sent[1] != sent[2])

        await transport.answer("stock_move", status: 201, json: Self.movement)
        let saved = await model.send(consume, repeating: .retry)
        #expect(saved)
        #expect(try await keys(transport).last == sent[2])
        #expect(!model.isUnanswered(consume))
    }

    @Test("Two screens share the unanswered movements until the sign-out")
    func sharedRegister() async {
        let register = UnansweredWrites()
        let services = DailyTransport.services(DailyTransport(["stock_move": (0, "")]))
        let service = LiveStockShoppingService(api: services.api, workspace: services.workspace)
        let first = StockShoppingStore(service: service, register: register)

        await first.send(consume)

        let second = StockShoppingStore(service: service, register: register)
        #expect(second.isUnanswered(consume))
        second.forgetWrites()
        #expect(!first.isUnanswered(consume))
    }

    @Test("Only CIP depends on the production module")
    func blocked() {
        #expect(!ScanShortAction.measure.isBlocked(production: true, stock: true))
        #expect(!ScanShortAction.closeStep.isBlocked(production: true, stock: true))
        #expect(ScanShortAction.cip.isBlocked(production: true, stock: false))
        #expect(ScanShortAction.deduct.isBlocked(production: false, stock: true))
        #expect(!ScanShortAction.lotBatches.isBlocked(production: true, stock: true))
    }

    @Test("The actions need the permissions that the server needs")
    func offered() {
        #expect(ScanShortAction.offered(kind: .vessel, permissions: ["field.view", "container.status"]) == [.cip])
        #expect(ScanShortAction.offered(kind: .container, permissions: ["container.status"]) == [.cip])
        #expect(ScanShortAction.offered(kind: .lot, permissions: ["container.status"]).isEmpty)
        #expect(ScanShortAction.offered(kind: .vessel, permissions: ["batch.record"]).isEmpty)
        #expect(
            ScanShortAction.offered(kind: .vessel, permissions: ["batch.record", "recipe.view"])
                == [.measure, .closeStep]
        )
        #expect(ScanShortAction.offered(kind: .lot, permissions: ["stock.move"]) == [.deduct, .count])
        #expect(ScanShortAction.offered(kind: .lot, permissions: ["recipe.view", "field.view"]) == [.lotBatches])
        #expect(ScanShortAction.offered(kind: .container, permissions: ["stock.move", "batch.record"]).isEmpty)
    }

    @Test("A scan screen without live objects offers no short action")
    func noLive() {
        let model = ScanStore(service: FixtureScanService(granted: ["stock.move"]))
        #expect(model.shortActions(for: .lot).isEmpty)
    }

    @Test("A tank card finds the batch of the tank")
    func tankBatch() async throws {
        let vessel = UUID()
        let json = """
        {"date":"2026-11-21","items":[{"vessel_id":"\(vessel.uuidString.lowercased())","vessel_name":"FV-1",\
        "status":"fermenting","alerts":[],"batch_id":"b1"}]}
        """
        let transport = DailyTransport(["tank_tour_get": (200, json)])
        let services = DailyTransport.services(transport)
        let service = LiveTankPlacementService(api: services.api, workspace: services.workspace)

        #expect(try await ScanTankBatch.batchID(vesselID: vessel, service: service) == "b1")
        #expect(try await ScanTankBatch.batchID(vesselID: UUID(), service: service) == nil)

        await transport.answer("tank_tour_get", status: 403, json: "{}")
        await #expect(throws: (any Error).self) {
            try await ScanTankBatch.batchID(vesselID: vessel, service: service)
        }
    }
}
