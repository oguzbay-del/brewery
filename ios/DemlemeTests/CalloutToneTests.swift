@testable import Demleme
import SwiftUI
import Testing

struct CalloutToneTests {
    @Test func thereAreFourTones() {
        #expect(CalloutTone.allCases.count == 4)
    }

    @Test func everyToneHasASymbolName() {
        for tone in CalloutTone.allCases {
            #expect(!tone.systemImage.isEmpty)
        }
    }

    @Test func everySymbolNameUsesTheFilledVariant() {
        for tone in CalloutTone.allCases {
            #expect(tone.systemImage.hasSuffix(".fill"))
        }
    }

    @Test func symbolNamesAreDifferent() {
        let names = Set(CalloutTone.allCases.map(\.systemImage))
        #expect(names.count == CalloutTone.allCases.count)
    }

    @Test func calloutColorForEqualsTheToneColor() {
        for tone in CalloutTone.allCases {
            let resolved: Color = Callout.color(for: tone)
            #expect(resolved == tone.color)
        }
    }

    @Test func successUsesTheCheckmarkSymbol() {
        #expect(CalloutTone.success.systemImage == "checkmark.circle.fill")
    }
}
