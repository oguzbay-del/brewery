@testable import Demleme
import Testing

/// Visible labels and accessible names (#2187).
@MainActor
struct UpliftLabelTests {
    @Test("Filter caption and VoiceOver text keep the label and the value")
    func filterLabelAndValueStayTogether() {
        #expect(UpliftLabels.filterCaption(title: "Klasör", value: "Tümü") == "Klasör: Tümü")
        #expect(UpliftLabels.filterCaption(title: "Etiket", value: "Tümü") == "Etiket: Tümü")
        #expect(UpliftLabels.filterVoiceOver(title: "Klasör", value: "Tümü") == "Klasör, Tümü")
        #expect(UpliftLabels.filterCaption(title: "Klasör", value: "Tümü")
            != UpliftLabels.filterCaption(title: "Etiket", value: "Tümü"))
    }

    @Test("Code field, batch scan and toolbar keep visible context")
    func scanAndToolbarKeepVisibleContext() {
        #expect(UpliftLabels.codeFieldShowsVisibleLabel)
        #expect(UpliftLabels.batchScanUsesButtonStyle)
        #expect(UpliftLabels.toolbarShowsTitleAndIcon)
        #expect(!UiText.text("scan.code_label", locale: .tr).isEmpty)
        #expect(!UiText.text("scan.code_label", locale: .en).isEmpty)
        #expect(!UiText.text("scan.batch_title", locale: .tr).isEmpty)
        #expect(!UiText.text("scan.batch_title", locale: .en).isEmpty)
    }

    @Test("Receive action names the ingredient and keeps a 44 pt target")
    func receiveActionNamesTheIngredient() {
        #expect(UpliftLabels.minTap == 44)
        #expect(UpliftLabels.receiveName(ingredient: "SafAle US-05", locale: .tr)
            == "SafAle US-05 için teslim al")
        #expect(UpliftLabels.receiveName(ingredient: "SafAle US-05", locale: .en)
            == "Receive for SafAle US-05")
        #expect(!UpliftLabels.receiveHint(locale: .tr).isEmpty)
        #expect(!UpliftLabels.receiveHint(locale: .en).isEmpty)
    }

    @Test("Toolbar names use the existing TR and EN fallback tables")
    func toolbarNamesStayLocalized() {
        #expect(PhoneMoreText.text("quick_batch_start", locale: .tr) == "Partiyi başlat")
        #expect(PhoneMoreText.text("quick_batch_start", locale: .en) == "Start batch")
        #expect(PhoneMoreText.text("title", locale: .tr) == "Diğer")
        #expect(PhoneMoreText.text("title", locale: .en) == "More")
    }
}
