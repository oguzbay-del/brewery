@testable import Demleme
import Foundation
import Testing

@MainActor
struct SupplierBarcodeTests {
    @Test("GS1 elements give the lot and the best-before day", arguments: [
        "]C1010950600013435217260630\u{1D}10AB-12",
        "010950600013435217260630" + "10AB-12",
        "\u{1D}10AB-12\u{1D}17260630",
        "(01)09506000134352(17)260630(10)AB-12",
        "010950600013435231030012501726063010AB-12",
        "]d217260600\u{1D}10AB-12",
    ])
    func gs1(code: String) {
        #expect(SupplierBarcode.read(code) == SupplierBarcode(lotCode: "AB-12", expiresOn: "2026-06-30"))
    }

    @Test("A code without GS1 elements is a lot code, a product number is not")
    func plain() {
        #expect(SupplierBarcode.read(" L-2026-7 ") == SupplierBarcode(lotCode: "L-2026-7", expiresOn: nil))
        #expect(SupplierBarcode.read("10023").lotCode == "10023")
        #expect(SupplierBarcode.read("4006381333931").lotCode == nil)
        #expect(SupplierBarcode.read("0109506000134352").lotCode == nil)
    }

    @Test("The year of a date follows the GS1 century window", arguments: [
        (2026, "761231", "2076-12-31"), (2026, "770101", "1977-01-01"), (2026, "990101", "1999-01-01"),
        (2080, "300101", "2130-01-01"), (2080, "310101", "2031-01-01"), (2099, "000200", "2100-02-28"),
    ])
    func century(year: Int, date: String, expected: String) {
        #expect(SupplierBarcode.read("(17)\(date)(10)A", currentYear: year).expiresOn == expected)
    }

    @Test("The lot search reads all pages and keeps only an equal lot code")
    func lotSearch() async throws {
        let page = #"""
        {"items":[{"id":"l1","quantity":1,"unit":"kg","lot_code":"AB-12"},\#
        {"id":"l2","quantity":1,"unit":"kg","lot_code":"AB-123"},\#
        {"id":"l3","quantity":2,"unit":"kg","lot_code":"ab-12"}],"next_cursor":"c2"}
        """#
        let transport = DailyTransport(["stock_lot_list": (200, page)])
        let services = DailyTransport.services(transport)
        let store = StockShoppingStore(
            service: LiveStockShoppingService(api: services.api, workspace: services.workspace)
        )

        let rows = try #require(await store.lots(barcode: "(10)AB-12"))

        // The stub repeats the cursor, so the search stops after the second page.
        #expect(rows.map(\.id) == ["l1", "l3", "l1", "l3"])
        let requests = await transport.requests("stock_lot_list")
        #expect(requests.count == 2)
        #expect(requests.first?.path.contains("q=AB-12") == true)
        #expect(requests.last?.path.contains("cursor=c2") == true)

        await transport.answer("stock_lot_list", status: 403, json: "{}")
        #expect(await store.lots(barcode: "AB-12") == nil)
        #expect(store.failureMessage == UiText.text("daily.denied"))
    }

    @Test("The title of a count shows the lot code")
    func countTitle() {
        let row = StockLotRow(id: "l1", name: "Pilsner", lotCode: "AB-12", quantity: 1, unit: "kg")
        #expect(StockForm.count(row).title == "Pilsner · AB-12")
    }

    @Test("A receipt sends the best-before day of the barcode")
    func receiptBody() async throws {
        let transport = DailyTransport(["stock_receive": (403, "{}")])
        let services = DailyTransport.services(transport)
        let store = StockShoppingStore(
            service: LiveStockShoppingService(api: services.api, workspace: services.workspace)
        )
        let form = StockForm(kind: .receive, targetID: "g1", title: "Pilsner", unit: "kg")
        let write = try #require(form.write(quantityText: "25", note: "AB-12", expiresOn: "2026-06-30"))

        let saved = await store.send(write)

        #expect(!saved)
        #expect(store.failureMessage == UiText.text("daily.denied"))
        let request = try #require(await transport.requests("stock_receive").first)
        #expect(request.path.hasSuffix("/stock/receipts"))
        #expect(request.body.contains("\"expires_on\":\"2026-06-30\""))
        #expect(request.body.contains("\"lot_code\":\"AB-12\""))
    }
}
