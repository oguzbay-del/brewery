@testable import Demleme
import Testing

/// VoiceOver names for stock, Today and summary cards (#2191).
@MainActor
struct UpliftAccessibilityTests {
    @Test("Shopping rows announce amount and received state")
    func shoppingRowsAnnounceState() {
        #expect(
            StockShoppingView.UpliftAccessibility.shoppingName(
                name: "Magnum", amount: "2 kg", checked: true, locale: .tr
            ) == "Magnum, 2 kg, alındı"
        )
        #expect(
            StockShoppingView.UpliftAccessibility.shoppingName(
                name: "Magnum", amount: "2 kg", checked: false, locale: .en
            ) == "Magnum, 2 kg, not received"
        )
    }

    @Test("Icon-only stock actions name the ingredient")
    func stockActionsNameTheIngredient() {
        #expect(
            StockShoppingView.UpliftAccessibility.receiveName(ingredient: "SafAle US-05", locale: .tr)
                == "SafAle US-05 için teslim al"
        )
        #expect(
            StockShoppingView.UpliftAccessibility.countName(
                ingredient: "Magnum", lot: "L-12", locale: .en
            ) == "Count Magnum, lot L-12"
        )
        #expect(!StockShoppingView.UpliftAccessibility.receiveHint(locale: .tr).isEmpty)
        #expect(!StockShoppingView.UpliftAccessibility.countHint(locale: .en).isEmpty)
    }

    @Test("Summary cards speak title, value, unit and status word")
    func summaryCardsSpeakValueAndStatus() {
        let badge = StatusBadge(tone: .ok, label: "In range", systemImage: "checkmark.circle.fill")
        #expect(
            SummaryCard.spokenLabel(
                title: "Measurement", value: "02:17", unit: "", footnote: "60 minutes left", badge: badge
            ) == "Measurement: 02:17, In range, 60 minutes left"
        )
    }

    @Test("Today complete action already carries the task name and time")
    func todayCompleteActionKeepsTaskAndTime() {
        let title = PhoneMoreText.text("complete_task", ["task": "Dry hop", "time": "11:00"], locale: .tr)
        #expect(title.contains("Dry hop"))
        #expect(title.contains("11:00"))
        #expect(PhoneMoreText.text("quick_batch_start", locale: .en) == "Start batch")
    }
}
