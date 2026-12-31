import Foundation
import Testing

@testable import Demleme

struct PurchasingTests {
    @Test("A received order offers only the close step")
    func stepsFollowTheStatus() {
        #expect(PurchasingOrderStatus.actions(for: "received") == [.close])
        #expect(PurchasingOrderStatus.actions(for: "draft") == [.submit, .cancel])
        #expect(PurchasingOrderStatus.actions(for: "closed").isEmpty)
        #expect(PurchasingOrderAction.cancel.needsReason)
        #expect(PurchasingOrderAction.confirm.needsDate)
    }

    @Test("A supplier form keeps the contacts after the first one")
    func supplierDraftKeepsContacts() throws {
        let data = Data(
            """
            {"id":"s1","version":3,"code":"TED-1","legal_name":"Malt Ltd","currency":"GBP",
             "payment_term_days":30,"status":"approved",
             "contacts":[{"full_name":"A","is_primary":true},{"full_name":"B","is_primary":false}]}
            """.utf8
        )
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        var draft = PurchasingSupplierDraft(try decoder.decode(PurchasingSupplier.self, from: data))
        #expect(draft.isComplete)
        draft.contactName = "C"
        #expect(draft.contacts.map(\.fullName) == ["C", "B"])
    }

    @Test("An order needs a supplier and complete lines")
    func orderDraftNeedsLines() {
        var draft = PurchasingOrderDraft()
        #expect(!draft.isComplete)
        draft.supplierID = "s1"
        draft.lines[0].itemID = "i1"
        draft.lines[0].quantity = "2"
        draft.lines[0].unit = "kg"
        draft.lines[0].unitPrice = "4"
        #expect(draft.isComplete)
    }

    @Test("A date keeps its day in the contract form")
    func dateRoundTrip() throws {
        let date = try #require(PurchasingFormat.date(from: "2026-12-31"))
        #expect(PurchasingFormat.string(from: date) == "2026-12-31")
    }
}
