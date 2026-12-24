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

    @Test("A barcode names a lot only when one lot has its code")
    func countMatch() {
        let rows = [
            StockLotRow(id: "l1", name: "Pilsner", lotCode: "AB-12", quantity: 1, unit: "kg"),
            StockLotRow(id: "l2", name: "Munich", lotCode: "M-1", quantity: 1, unit: "kg"),
            StockLotRow(id: "l3", name: "Vienna", lotCode: "M-1", quantity: 1, unit: "kg"),
        ]
        #expect(StockShoppingView.lot(barcode: "(10)ab-12", in: rows)?.id == "l1")
        #expect(StockShoppingView.lot(barcode: "M-1", in: rows) == nil)
        #expect(StockShoppingView.lot(barcode: "none", in: rows) == nil)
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
