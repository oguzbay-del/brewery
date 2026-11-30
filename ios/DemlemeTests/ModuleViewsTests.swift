import Testing

@testable import Demleme

/// Tests for the state text of a module row (`ModulesListView.stateText`).
///
/// `ModulesListView` conforms to the SwiftUI `View` protocol. The protocol is main actor
/// isolated, so the type and its static members are main actor isolated. The suite uses the
/// same isolation.
@MainActor
@Suite("ModulesListView.stateText")
struct ModuleViewsTests {
    private func snapshot(enabled: Bool, readOnly: Bool) -> ModuleSnapshot {
        ModuleSnapshot(id: "core", enabled: enabled, readOnly: readOnly)
    }

    private func expectedText(_ key: String) -> String {
        UiText.text(key)
    }

    @Test("An enabled module shows the on text")
    func enabledShowsOnText() {
        let text = ModulesListView.stateText(snapshot(enabled: true, readOnly: false))

        #expect(text == expectedText("modules.on"))
        #expect(text != expectedText("modules.off"))
        #expect(text != expectedText("modules.read_only"))
    }

    @Test("A disabled module shows the off text")
    func disabledShowsOffText() {
        let text = ModulesListView.stateText(snapshot(enabled: false, readOnly: false))

        #expect(text == expectedText("modules.off"))
        #expect(text != expectedText("modules.on"))
        #expect(text != expectedText("modules.read_only"))
    }

    @Test("Read only has precedence over enabled")
    func readOnlyWinsOverEnabled() {
        let text = ModulesListView.stateText(snapshot(enabled: true, readOnly: true))

        #expect(text == expectedText("modules.read_only"))
        #expect(text != expectedText("modules.on"))
        #expect(text != expectedText("modules.off"))
    }

    @Test("Read only has precedence over disabled")
    func readOnlyWinsOverDisabled() {
        let text = ModulesListView.stateText(snapshot(enabled: false, readOnly: true))

        #expect(text == expectedText("modules.read_only"))
        #expect(text != expectedText("modules.on"))
        #expect(text != expectedText("modules.off"))
    }

    @Test("The Turkish catalog has three different module state texts")
    func turkishCatalogTextsAreDifferent() {
        expectDifferentStateTexts(locale: .tr)
    }

    @Test("The English catalog has three different module state texts")
    func englishCatalogTextsAreDifferent() {
        expectDifferentStateTexts(locale: .en)
    }

    /// Checks that the three catalog texts exist and differ for one locale.
    ///
    /// `UiText.text` returns the key when the catalog has no entry for the key.
    /// This check finds a wrong key mapping and a missing catalog entry.
    private func expectDifferentStateTexts(locale: KatalogLocale) {
        let on = UiText.text("modules.on", locale: locale)
        let off = UiText.text("modules.off", locale: locale)
        let readOnly = UiText.text("modules.read_only", locale: locale)

        #expect(on != "modules.on")
        #expect(off != "modules.off")
        #expect(readOnly != "modules.read_only")

        #expect(on != off)
        #expect(on != readOnly)
        #expect(off != readOnly)
    }
}
