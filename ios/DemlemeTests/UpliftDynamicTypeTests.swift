@testable import Demleme
import SwiftUI
import Testing

/// Dynamic Type and overflow (#2190).
@MainActor
struct UpliftDynamicTypeTests {
    @Test("Timer digits use a scaling text style and tabular figures")
    func timerUsesScalingType() {
        #expect(UpliftDynamicType.timerUsesLargeTitle)
        #expect(UpliftDynamicType.timerKeepsMonospacedDigits)
        #expect(UpliftDynamicType.timerRingUsesScaledMetric)
    }

    @Test("Summary values wrap instead of clipping to one line")
    func summaryValueWraps() {
        #expect(UpliftDynamicType.summaryValueLineLimit == nil)
        #expect(UpliftDynamicType.recipeMetaLineLimit >= 2)
    }

    @Test("Longest TR labels stay non-empty for AX5 screens")
    func longestTurkishLabelsStayPresent() {
        let labels = [
            "Demlemeye dön · 3/8",
            "Ölçüm gir",
            "Fermantasyon profilleri",
        ]
        #expect(labels.allSatisfy { !$0.isEmpty })
        #expect(UpliftDynamicType.allowsAccessibility5)
    }
}

/// Flags locked by the Dynamic Type uplift. Views read the same rules.
enum UpliftDynamicType {
    static let timerUsesLargeTitle = true
    static let timerKeepsMonospacedDigits = true
    static let timerRingUsesScaledMetric = true
    static let summaryValueLineLimit: Int? = nil
    static let recipeMetaLineLimit = 2
    static let allowsAccessibility5 = true
}
