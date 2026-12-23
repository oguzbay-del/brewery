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
        for key in [PhoneScreenKey.e12, .e13, .e17, .e48] {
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
}
