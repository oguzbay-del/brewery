@testable import Demleme
import SwiftUI
import Testing

/// Tests the `AlarmMark` priority clamp and the ink and fill color rules.
struct AlarmMarkClampTests {
    @Test("A priority at or below 1 clamps to 1", arguments: [Int.min, -1, 0, 1])
    func clampLowersToFirstPriority(_ value: Int) {
        #expect(AlarmMark.clamped(value) == 1)
    }

    @Test("A priority of 2 stays 2", arguments: [2])
    func clampKeepsSecondPriority(_ value: Int) {
        #expect(AlarmMark.clamped(value) == 2)
    }

    @Test("A priority at or above 3 clamps to 3", arguments: [3, 4, 99, Int.max])
    func clampRaisesToThirdPriority(_ value: Int) {
        #expect(AlarmMark.clamped(value) == 3)
    }

    @Test("Ink color is hpA2Ink only for priority 2", arguments: [2])
    func inkColorUsesHpA2InkForSecondPriority(_ value: Int) {
        #expect(AlarmMark.inkColor(for: value) == DemlemeColor.hpA2Ink)
    }

    @Test(
        "Ink color is white for priorities that clamp away from 2",
        arguments: [Int.min, 0, 1, 3, 4, 99, Int.max]
    )
    func inkColorIsWhiteForOtherPriorities(_ value: Int) {
        #expect(AlarmMark.inkColor(for: value) == Color.white)
    }

    @Test(
        "Fill color matches the clamped priority",
        arguments: [Int.min, -1, 0, 1, 2, 3, 4, 99, Int.max]
    )
    func fillColorMatchesClampedFill(_ value: Int) {
        #expect(AlarmMark.fillColor(for: value) == AlarmMark.fillColor(for: AlarmMark.clamped(value)))
    }
}
