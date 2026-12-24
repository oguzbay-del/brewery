@testable import Demleme
import Foundation
import Testing

@MainActor
struct DailyInputTests {
    @Test("A decimal comma and a decimal point give the same number")
    func comma() {
        #expect(DailyInput.number("1,5") == 1.5)
        #expect(DailyInput.number(" 1.5 ") == 1.5)
        #expect(DailyInput.positiveNumber("20,5") == 20.5)
        #expect(DailyInput.positiveNumber("0") == nil)
    }

    @Test("Only a field with text that is not a number is unreadable")
    func unreadable() {
        #expect(!DailyInput.isUnreadable("  "))
        #expect(!DailyInput.isUnreadable("2,5"))
        #expect(DailyInput.isUnreadable("2,5 %"))
        #expect(DailyInput.invalidMessage("pH", locale: .en) == "pH: Enter a valid number")
    }

    @Test("The CIP sheet names the unreadable number field")
    func cipFields() {
        #expect(IPadE22CipLogCreateSheet.unreadableLabel(concentration: "1,5", temperature: "") == nil)
        #expect(
            IPadE22CipLogCreateSheet.unreadableLabel(concentration: "x", temperature: "65")
                == "concentration_label"
        )
        #expect(
            IPadE22CipLogCreateSheet.unreadableLabel(concentration: "1", temperature: "hot")
                == "temperature_label"
        )
    }

    @Test("A failed read shows the catalog text, not the technical text")
    func loadFailure() {
        #expect(
            LoadFailureText.message(APIError.unexpected(status: 403), locale: .en)
                == UiText.text("daily.denied", locale: .en)
        )
        #expect(
            LoadFailureText.message(URLError(.timedOut), locale: .en)
                == UiText.text("daily.error", locale: .en)
        )
        #expect(
            LivePhoneE16Tools.failureText(APIError.unexpected(status: 500))
                == UiText.text("how_calculated.error")
        )
    }

    @Test("A receipt with a decimal comma reaches the server from both short forms")
    func shortForms() async throws {
        let ingredient = "0192f1c0-7a3b-7000-8000-0000000000a1"
        let values = ["ingredient_id": ingredient, "quantity": "2,5"]
        let transport = DailyTransport(["stock_receive": (201, "{}")])
        let services = DailyTransport.services(transport)

        // The stub answer is not a full result; only the sent body matters here.
        try? await LivePhoneDeliveryService(api: services.api, workspace: services.workspace)
            .perform(route: PhoneDeliveryRoute(screen: .e31), operation: "stock_receive", values: values)
        try? await LiveScreenPackageService(api: services.api, workspace: services.workspace)
            .perform(key: .e31, action: "receive-stock", values: values, request: .init())

        let quantities = try await transport.requests("stock_receive").map { request -> Double? in
            let body = try JSONSerialization.jsonObject(with: Data(request.body.utf8))
            return ((body as? [String: Any])?["quantity"] as? NSNumber)?.doubleValue
        }
        #expect(quantities == [2.5, 2.5])
    }
}
