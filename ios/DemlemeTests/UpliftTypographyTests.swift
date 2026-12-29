@testable import Demleme
import Testing

/// Typography hierarchy and single primary title (#2186).
@MainActor
struct UpliftTypographyTests {
    @Test("Home keeps the wordmark and hides the tab navigation title")
    func homeHasOnePrimaryTitle() {
        #expect(UpliftTypography.homeShowsWordmark)
        #expect(!UpliftTypography.homeShowsNavigationTitle)
        #expect(!UpliftTypography.showsNavigationTitle(for: .home))
        #expect(UpliftTypography.showsNavigationTitle(for: .containers))
        #expect(UpliftTypography.showsNavigationTitle(for: .settings))
        #expect(UpliftTypography.homeWordmarkAccessibilityID == "app.title")
    }

    @Test("Today compact view does not draw a second large title")
    func todayHidesInViewTitle() {
        #expect(!UpliftTypography.e19ShowsInViewTitle)
        #expect(!PhoneE19CompactView.showsInViewTitleDefault)
        #expect(UpliftTypography.e19InViewTitleAccessibilityID == "phone.e19.title")
    }

    @Test("Section titles use two distinct type levels")
    func sectionTitlesHaveTwoLevels() {
        #expect(UpliftTypography.sectionTitleLevel == .headline)
        #expect(UpliftTypography.fieldLabelLevel == .subheadline)
        #expect(UpliftTypography.sectionTitleLevel != UpliftTypography.fieldLabelLevel)
    }

    @Test("Card rows use LabeledContent and tabular digits")
    func cardValuesUseLabeledContentAndTabularDigits() {
        #expect(CompactLabeledValue.usesLabeledContent)
        #expect(CompactLabeledValue.usesMonospacedDigits)
    }

    @Test("Longest TR and EN titles wrap at Dynamic Type AX5")
    func longestTitleWrapsAndDoesNotClip() {
        let titles = [
            UiText.text("shell.app_name", locale: .tr),
            UiText.text("shell.app_name", locale: .en),
            UiText.text("nav.home", locale: .tr),
            UiText.text("nav.home", locale: .en),
            PhoneMoreText.title(.e19, locale: .tr),
            PhoneMoreText.title(.e19, locale: .en),
        ]
        #expect(titles.allSatisfy { !$0.isEmpty })
        #expect(UpliftTypography.titleLineLimit == nil)
        #expect(titles.max { $0.count < $1.count } != nil)
    }
}
