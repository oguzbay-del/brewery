@testable import Demleme
import Foundation
import Testing

struct ScreenTipTests {
    /// The tips name buttons of the screens, so a missing catalog text must not show its key.
    @Test(arguments: ScreenTip.allCases, KatalogLocale.allCases)
    func tipHasCompleteText(tip: ScreenTip, locale: KatalogLocale) {
        let message = tip.message(locale: locale)
        #expect(!message.isEmpty)
        #expect(!message.contains("e12."))
        #expect(!message.contains("calibration."))
    }

    @Test func tipsAreTranslatedAndKeptApart() {
        for tip in ScreenTip.allCases {
            #expect(tip.message(locale: .tr) != tip.message(locale: .en))
        }
        #expect(Set(ScreenTip.allCases.map(\.storageKey)).count == ScreenTip.allCases.count)
    }
}

struct LegalLinksTests {
    @Test func linksGoToThePagesOfTheLanguage() {
        #expect(LegalPage.privacy.url(locale: .en)?.absoluteString == "https://gristora.com/privacy/")
        #expect(LegalPage.terms.url(locale: .en)?.absoluteString == "https://gristora.com/terms/")
        #expect(LegalPage.privacy.url(locale: .tr)?.absoluteString == "https://gristora.com/tr/privacy/")
        #expect(LegalPage.terms.url(locale: .tr)?.absoluteString == "https://gristora.com/tr/terms/")
    }
}
