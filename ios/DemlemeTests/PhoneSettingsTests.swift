@testable import Demleme
import SwiftUI
import Testing

struct PhoneAppearanceTests {
    @Test func storedDarkModeUsesDarkColorScheme() {
        let appearance = PhoneAppearance(storedValue: "dark")
        #expect(appearance == .dark)
        #expect(appearance.preferredColorScheme == .dark)
    }

    @Test func systemModeKeepsTheSystemColorScheme() {
        let appearance = PhoneAppearance(storedValue: "system")
        #expect(appearance == .system)
        #expect(appearance.preferredColorScheme == nil)
    }

    @Test func unknownStoredValueFallsBackToSystem() {
        let appearance = PhoneAppearance(storedValue: "invalid")
        #expect(appearance == .system)
        #expect(appearance.preferredColorScheme == nil)
    }
}
