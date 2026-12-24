@testable import Demleme
import Foundation
import HTTPTypes
import Testing

@MainActor
struct StockShoppingTests {
    private static let item = """
    {"id":"i1","ingredient_id":"g1","ingredient_name":"Pilsner","quantity":1.2,"unit":"kg",\
    "checked":false,"version":2}
    """
    private static let checkedItem = """
    {"id":"i1","ingredient_id":"g1","ingredient_name":"Pilsner","quantity":1.2,"unit":"kg",\
    "checked":true,"version":3}
    """

    private func transport(update: (status: Int, json: String)) -> DailyTransport {
        DailyTransport([
            "shopping_list": (200, "{\"items\":[\(Self.item)]}"),
            "stock_totals": (200, #"{"items":[{"ingredient_id":"g1","quantity":48,"unit":"kg"}],"warnings":[]}"#),
            "stock_lot_list": (200, #"{"items":[{"id":"l1","quantity":0.4,"unit":"kg","lot_code":"L-1"}]}"#),
            "shopping_update": update,
        ])
    }

    private func store(_ transport: DailyTransport) -> StockShoppingStore {
        let services = DailyTransport.services(transport)
        return StockShoppingStore(
            service: LiveStockShoppingService(api: services.api, workspace: services.workspace)
        )
    }

    @Test("A check off sends the version as If-Match and shows the server row")
    func checkOff() async throws {
        let transport = transport(update: (200, Self.checkedItem))
        let model = store(transport)
        await model.reload()
        guard case let .ready(data) = model.load, let row = data.shopping.first else {
            Issue.record("not ready")
            return
        }
        #expect(data.totals.map(\.quantity) == [48])
        #expect(data.lots.map(\.lotCode) == ["L-1"])

        await model.setChecked(true, item: row)

        let request = try #require(await transport.requests("shopping_update").first)
        #expect(request.headers[.ifMatch] == "\"2\"")
        #expect(request.body.contains("\"checked\":true"))
        guard case let .ready(saved) = model.load else {
            Issue.record("not ready")
            return
        }
        #expect(saved.shopping.map(\.version) == [3])
    }

    @Test("A changed item shows the stale message")
    func stale() async {
        let model = store(transport(update: (412, "{}")))
        await model.reload()
        guard case let .ready(data) = model.load, let row = data.shopping.first else {
            Issue.record("not ready")
            return
        }

        await model.setChecked(true, item: row)

        #expect(model.failureMessage == UiText.text("daily.stale"))
    }

    @Test("A retry of the same receipt sends the same Idempotency-Key")
    func retryKey() async throws {
        let transport = transport(update: (200, Self.checkedItem))
        let model = store(transport)
        let write = StockWrite.receive(ingredientID: "g1", unit: "kg", quantity: 2.5, lotCode: "L-2")
        let header = try #require(HTTPField.Name("Idempotency-Key"))
        model.startDraft()

        let first = await model.send(write)
        await model.send(write)
        await model.send(.receive(ingredientID: "g1", unit: "kg", quantity: 3, lotCode: "L-2"))
        model.startDraft()
        await model.send(.receive(ingredientID: "g1", unit: "kg", quantity: 3, lotCode: "L-2"))

        let keys = await transport.requests("stock_receive").map { $0.headers[header] }
        #expect(!first)
        #expect(keys.count == 4)
        #expect(keys[0] != nil)
        #expect(keys[0] == keys[1])
        #expect(keys[1] != keys[2])
        #expect(keys[2] != keys[3])
    }

    @Test("A form gives a write only for a usable quantity")
    func forms() {
        let receive = StockForm(kind: .receive, targetID: "g1", title: "Pilsner", unit: "kg")
        #expect(receive.write(quantityText: "0", note: "") == nil)
        #expect(
            receive.write(quantityText: "2,5", note: " L-2 ")
                == .receive(ingredientID: "g1", unit: "kg", quantity: 2.5, lotCode: "L-2")
        )
        let count = StockForm(kind: .count, targetID: "l1", title: "Pilsner", unit: "kg")
        #expect(count.write(quantityText: "0", note: "count") == .count(lotID: "l1", quantity: 0, reason: "count"))
    }
}

struct PhoneProductionBoardRowTests {
    @Test("The iPhone board row is in İşletme mode only")
    func boardMode() {
        #expect(PhoneDailyScreensSection.showsBoard(mode: "business"))
        #expect(OperatorView.Copy.productionBoard.title.key == "production_board.title")
        #expect(OperatorView.Copy().title.key == "operator.title")
        #expect(!PhoneDailyScreensSection.showsBoard(mode: "home"))
        #expect(!PhoneDailyScreensSection.showsBoard(mode: nil))
    }
}
