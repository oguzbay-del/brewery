import SwiftUI

/// The unit conversions of a purchase item: 1 unit is `factor` base units.
struct TradeUnitSection: View {
    @Binding var draft: PurchaseItemDraft

    var body: some View {
        Section(TradeText.units) {
            ForEach($draft.units) { $row in
                TradeTextField(label: TradeText.unit, text: $row.unit)
                TradeTextField(label: TradeText.factor, text: $row.factor, keyboard: .decimalPad)
                Toggle(TradeText.purchaseDefault, isOn: purchaseDefault(row))
                Button(TradeText.removeUnit, role: .destructive) {
                    let rowID = row.id
                    draft.units.removeAll { $0.id == rowID }
                }
            }
            Button(TradeText.addUnit, systemImage: "plus") {
                draft.units.append(TradeUnitRow())
            }
            .accessibilityIdentifier("trade.units.add")
        }
    }

    private func purchaseDefault(_ row: TradeUnitRow) -> Binding<Bool> {
        Binding(
            get: { row.isPurchaseDefault },
            set: { draft.setPurchaseDefault(row.id, $0) }
        )
    }
}
