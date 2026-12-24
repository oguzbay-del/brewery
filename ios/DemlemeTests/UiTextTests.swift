@testable import Demleme
import Foundation
import Testing

struct UiTextTests {
    /// A key that the text catalog does not contain.
    private static let missingKey = "ui_text_tests.no_such_key_593"

    @Test func textReplacesPlaceholdersInCatalogText() {
        #expect(UiText.text("modules.upgrade_title", ["module": "Stok"], locale: .tr) == "Stok modülü kapalı")
        #expect(UiText.text("modules.upgrade_title", ["module": "Stock"], locale: .en) == "The Stock module is off")
    }

    @Test func textReplacesPlaceholdersInFallbackTemplate() {
        let result = UiText.text(
            Self.missingKey,
            ["module": "Mash"],
            locale: .en,
            fallback: "The {module} module is off"
        )
        #expect(result == "The Mash module is off")
    }

    @Test func unknownKeyWithoutFallbackReturnsKey() {
        #expect(UiText.text(Self.missingKey, locale: .en) == Self.missingKey)
        #expect(UiText.text(Self.missingKey, locale: .tr) == Self.missingKey)
    }

    @Test func unknownKeyWithFallbackReturnsFallback() {
        #expect(UiText.text(Self.missingKey, locale: .en, fallback: "Fallback text") == "Fallback text")
        #expect(UiText.text(Self.missingKey, locale: .tr, fallback: "Fallback text") == "Fallback text")
    }

    @Test func moduleNameUsesCatalogOrFallsBackToIdentifier() {
        #expect(UiText.moduleName("production", locale: .en) == "Production")
        #expect(UiText.moduleName("no_such_module", locale: .en) == "no_such_module")
        #expect(UiText.moduleName("no_such_module", locale: .tr) == "no_such_module")
    }

    @Test func unitSymbolUsesCatalogOrFallsBackToCode() {
        #expect(UiText.unitSymbol("l", locale: .en) == "L")
        #expect(UiText.unitSymbol("l", locale: .tr) == "L")
        #expect(UiText.unitSymbol("no_such_unit", locale: .en) == "no_such_unit")
        #expect(UiText.unitSymbol("no_such_unit", locale: .tr) == "no_such_unit")
    }

    @Test func numberUsesTheLocaleDecimalSeparator() {
        #expect(UiText.number(1.5, locale: .en) == "1\(Self.decimalSeparator(for: .en))5")
        #expect(UiText.number(1.5, locale: .tr) == "1\(Self.decimalSeparator(for: .tr))5")
    }

    @Test func quantityCombinesNumberAndCatalogUnitSymbol() {
        #expect(UiText.quantity(1.5, unitCode: "l", locale: .en) == "1\(Self.decimalSeparator(for: .en))5\u{00A0}L")
        #expect(UiText.quantity(1.5, unitCode: "l", locale: .tr) == "1\(Self.decimalSeparator(for: .tr))5\u{00A0}L")
    }

    /// Separator that Foundation uses when it formats a number with the locale of `locale`.
    private static func decimalSeparator(for locale: KatalogLocale) -> String {
        Locale(identifier: locale.rawValue).decimalSeparator ?? "."
    }
}
