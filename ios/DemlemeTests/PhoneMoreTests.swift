@testable import Demleme
import Foundation
import Testing

struct PhoneMoreTests {
    @Test("The calendar list asks for today and the next 60 days")
    func calendarRange() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try #require(TimeZone(identifier: "Europe/Istanbul"))
        let start = try #require(calendar.date(from: DateComponents(year: 2026, month: 12, day: 21, hour: 9)))
        let request = PhoneMoreText.calendarRequest(from: start, calendar: calendar)
        #expect(request.from == "2026-12-21")
        #expect(request.to == "2027-02-19")
    }

    @Test("Delivery screens of the list show no write action")
    func deliveryTextHasNoAction() {
        for screen in [PhoneDeliveryScreen.e27, .e32, .e33, .e36] {
            let text = PhoneMoreText.deliveryText(screen, locale: .en)
            #expect(text.actionTitle == nil)
            #expect(!text.title.isEmpty)
        }
        #expect(PhoneMoreText.deliveryText(.e36, locale: .en).searchPlaceholder != nil)
        #expect(PhoneMoreText.deliveryText(.e27, locale: .en).searchPlaceholder == nil)
    }

    @Test("Every list title has Turkish and English text")
    func titlesInBothLanguages() {
        for screen in PhoneMoreScreen.allCases {
            #expect(PhoneMoreText.english["title_\(screen.rawValue)"] != nil)
            #expect(PhoneMoreText.turkish["title_\(screen.rawValue)"] != nil)
        }
        #expect(Set(PhoneMoreText.english.keys) == Set(PhoneMoreText.turkish.keys))
    }

    @Test("The list opens only screens in the iPhone scope")
    func screensAreInPhoneScope() {
        for key in [PhoneScreenKey.e12, .e13, .e16, .e17, .e48] {
            #expect(PhoneScreenScope.mode(for: key) != .outOfScope)
        }
        for screen in [PhoneDeliveryScreen.e27, .e32, .e33] {
            #expect(screen.mode == .readOnly)
        }
    }

    @Test("The E12 detail shows the server values with catalog labels")
    func waterProfileDetail() {
        let profile = LivePhoneE12Loader.profile(
            ["id": "w1", "name": "Tap", "kind": "source", "calcium_mg_l": 40, "ph": NSNull(), "notes": ""],
            locale: .en
        )
        #expect(profile?.name == "Tap")
        #expect(profile?.fields.map(\.id) == ["kind", "calcium_mg_l"])
        #expect(profile?.fields.first?.value == "Source")
        #expect(profile?.fields.last?.label == "Calcium (mg/L)")
    }

    @Test("The E17 detail shows the server values with catalog labels")
    func ingredientDetail() {
        let detail = LivePhoneE17Loader.detail(
            [
                "name": "Citra", "kind": "hop", "source": "library", "origin": "US",
                "manufacturer": "", "notes": NSNull(),
            ],
            id: "i1"
        )
        #expect(detail.name == "Citra")
        #expect(detail.fields.map(\.id) == ["kind", "source", "origin"])
        #expect(detail.fields.first?.value == UiText.text("inventory.kind_hop"))
    }

    @Test("The More list has the E16 tools row")
    func toolsRowExists() {
        #expect(PhoneMoreScreen.allCases.contains(.e16))
        #expect(!PhoneMoreText.title(.e16).isEmpty)
        #expect(PhoneMoreText.english["title_e16"] == "Tools")
        #expect(PhoneMoreText.turkish["title_e16"] == "Araçlar")
    }

    @Test("The More list has the E49 tank row")
    func tankRowExists() {
        #expect(PhoneMoreScreen.allCases.contains(.e49))
        #expect(PhoneScreenScope.mode(for: .e49) != .outOfScope)
        #expect(PhoneMoreText.title(.e49, locale: .en) == "Tank detail")
        #expect(PhoneMoreText.title(.e49, locale: .tr) == "Tank detayı")
    }

    @Test("The More list has the E50 lot trace row")
    func lotTraceRowExists() {
        #expect(PhoneMoreScreen.allCases.contains(.e50))
        #expect(PhoneScreenScope.mode(for: .e50) != .outOfScope)
        #expect(PhoneMoreText.title(.e50, locale: .en) == "Lot traceability")
        #expect(PhoneMoreText.title(.e50, locale: .tr) == "Lot izlenebilirliği")
    }

    @Test("The recipe reader link to E51 is in the iPhone scope and has both texts")
    func explanationLink() {
        #expect(PhoneScreenScope.mode(for: .e51) != .outOfScope)
        #expect(PhoneMoreText.text("title_e51", locale: .en) == "Calculation explanation")
        #expect(PhoneMoreText.text("title_e51", locale: .tr) == "Hesap açıklaması")
    }

    @Test("The More list has the E30 pairing row, and the policy permits device_create")
    func pairingRowExists() {
        #expect(PhoneMoreScreen.allCases.contains(.e30))
        #expect(PhoneMoreText.title(.e30, locale: .tr) == "Cihaz eşleştirme")
        #expect(PhoneDeliveryActionPolicy.permits(operation: "device_create", for: .e30))
    }

    @MainActor
    @Test("The E62 row shows the sign-in methods and passkeys; E48 keeps the sessions")
    func signInMethodsRow() {
        #expect(PhoneMoreScreen.allCases.contains(.e62))
        #expect(PhoneScreenScope.mode(for: .e62) == .full)
        #expect(PhoneMoreText.title(.e62, locale: .en) == "Sign-in methods")
        #expect(PhoneMoreText.title(.e62, locale: .tr) == "Giriş yöntemleri")
        #expect(AccountLinkingScreen.phoneSections == [.email, .providers, .methods, .passkeys])
        #expect(AccountLinkingScreen.phoneSections.isDisjoint(with: PhoneE48CompactView.sections))
    }

    @Test("The More list has the E63 support row")
    func supportRowExists() {
        #expect(PhoneMoreScreen.allCases.contains(.e63))
        #expect(PhoneScreenScope.mode(for: .e63) != .outOfScope)
        #expect(PhoneMoreText.title(.e63, locale: .en) == "Help and support")
        #expect(PhoneMoreText.title(.e63, locale: .tr) == "Yardım ve destek")
    }

    @MainActor
    @Test("An E63 row shows the server number, status and topic of a request")
    func supportRowText() {
        let id = UUID()
        let request = SupportRequest(
            id: id,
            publicNumber: 12,
            topic: "device",
            title: "Sensor",
            status: "answered",
            relatedRecordKind: nil,
            relatedRecordID: nil,
            previousRequestID: nil,
            createdAt: Date(timeIntervalSince1970: 0),
            updatedAt: Date(timeIntervalSince1970: 0),
            version: 1
        )
        let row = PhoneSupportDestination.row(request, text: .app(locale: .en))
        #expect(row.id == id.uuidString)
        #expect(row.title == "Sensor")
        #expect(row.subtitle == "#12 · Answered · Device")
    }

    @MainActor
    @Test("The E29 equipment row is in the list in a Home workspace only")
    func equipmentRow() {
        #expect(PhoneMoreScreen.allCases.contains(.e29))
        #expect(PhoneMoreView.offersEquipmentWizard(mode: "home"))
        #expect(!PhoneMoreView.offersEquipmentWizard(mode: "business"))
        #expect(!PhoneMoreView.offersEquipmentWizard(mode: nil))
        #expect(PhoneMoreText.title(.e29, locale: .en) == "Equipment wizard")
        #expect(PhoneMoreText.title(.e29, locale: .tr) == "Ekipman sihirbazı")
    }

    @Test("A required wizard answer cannot be empty", arguments: [
        PhoneEquipmentWizardField.method, .batchVolume, .kettleVolume,
    ])
    func wizardRequired(field: PhoneEquipmentWizardField) {
        #expect(PhoneEquipmentWizardCheck.issue(field, value: "  ") == .required)
    }

    @Test("Efficiency and name can be empty")
    func wizardOptional() {
        #expect(PhoneEquipmentWizardCheck.issue(.efficiency, value: "") == nil)
        #expect(PhoneEquipmentWizardCheck.issue(.name, value: "") == nil)
    }

    @Test("Volumes are over 0 and at most 10000 litres")
    func wizardVolumeRange() {
        for field in [PhoneEquipmentWizardField.batchVolume, .kettleVolume] {
            #expect(PhoneEquipmentWizardCheck.issue(field, value: "20,5") == nil)
            #expect(PhoneEquipmentWizardCheck.issue(field, value: "10000") == nil)
            #expect(PhoneEquipmentWizardCheck.issue(field, value: "0") == .notOverZero(max: 10_000))
            #expect(PhoneEquipmentWizardCheck.issue(field, value: "10001") == .notOverZero(max: 10_000))
            #expect(PhoneEquipmentWizardCheck.issue(field, value: "abc") == .notANumber)
            #expect(PhoneEquipmentWizardCheck.issue(field, value: "nan") == .notANumber)
        }
    }

    @Test("Efficiency is from 0 to 100 and the name has at most 200 characters")
    func wizardEfficiencyAndName() {
        #expect(PhoneEquipmentWizardCheck.issue(.efficiency, value: "0") == nil)
        #expect(PhoneEquipmentWizardCheck.issue(.efficiency, value: "100") == nil)
        #expect(
            PhoneEquipmentWizardCheck.issue(.efficiency, value: "101") == .outOfRange(min: 0, max: 100)
        )
        let long = String(repeating: "a", count: 201)
        #expect(PhoneEquipmentWizardCheck.issue(.name, value: long) == .tooLong(max: 200))
    }

    @Test("The request values use a decimal point and omit empty answers")
    func wizardRequestValues() {
        let values = PhoneEquipmentWizardCheck.requestValues([
            .method: "biab", .batchVolume: " 20,5 ", .kettleVolume: "30", .efficiency: "", .name: " ",
        ])
        #expect(values == ["method": "biab", "batch_volume_l": "20.5", "kettle_volume_l": "30.0"])
    }

    @MainActor
    @Test("The E29 store sends equipment_wizard and reports the result")
    func wizardStoreReportsResult() async {
        let store = PhoneDeliveryStore(
            service: FixturePhoneDeliveryService(
                snapshot: PhoneDeliverySnapshot(route: PhoneDeliveryRoute(screen: .e29), rows: [])
            )
        )
        let route = PhoneDeliveryRoute(screen: .e29)
        #expect(await store.perform(route: route, operation: "equipment_wizard", values: [:]))
        #expect(await store.perform(route: route, operation: "stock_receive", values: [:]) == false)
    }

    @Test("A confirmed pairing sends the trimmed name and the kind")
    func pairingValues() {
        let values = PhoneDevicePairingView.pairingValues(name: " Tilt Red \n", kind: "tilt")
        #expect(values == ["name": "Tilt Red", "kind": "tilt"])
    }

    @Test("The recipe wizard button is on the iPhone in Home mode only")
    func wizardButton() {
        for (isPad, mode, expected) in [(false, "home", true), (false, "business", false), (true, "home", false)] {
            let templates = RecipeBatchRoute.offersTemplates(isPad: isPad, mode: mode)
            #expect(RecipeBatchRoute.offersWizard(isPad: isPad, offersTemplates: templates) == expected)
        }
    }

    @MainActor
    @Test("The E16 model sends the refractometer request to the transport")
    func e16SendsRefractometerRequest() async {
        let transport = StubPhoneE16Transport()
        let model = LivePhoneE16Tools(transport: transport)
        let request = PhoneE16ToolRequest.refractometerUnfermented(brix: "12")

        await model.perform(request)

        #expect(transport.requests == [request])
        #expect(model.results.map(\.value) == ["5.2"])
        #expect(model.results.first?.id.hasPrefix("refractometer_unfermented") == true)
    }

    @MainActor
    @Test("The E16 model shows the error text as a result row")
    func e16ShowsErrorRow() async {
        let transport = StubPhoneE16Transport()
        transport.failure = StubPhoneE16Error()
        let model = LivePhoneE16Tools(transport: transport)

        await model.perform(
            .gravityConvert(
                reading: "1.050",
                fromUnit: "sg",
                toUnit: "plato"
            )
        )

        #expect(model.results.map(\.value) == ["The server is down"])
    }
}

@MainActor
private final class StubPhoneE16Transport: PhoneE16ToolTransport {
    private(set) var requests: [PhoneE16ToolRequest] = []
    var failure: (any Error)?
    var value = "5.2"

    func send(_ request: PhoneE16ToolRequest) async throws -> [PhoneE16ToolResult] {
        requests.append(request)
        if let failure {
            throw failure
        }
        return [
            PhoneE16ToolResult(id: request.action.id, title: "ABV", value: value)
        ]
    }
}

private struct StubPhoneE16Error: LocalizedError {
    var errorDescription: String? { "The server is down" }
}
