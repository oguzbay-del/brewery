import SwiftUI

struct CalculationExplanationView: View {
    let explanation: CalculationExplanation

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            CalculationResultView(result: explanation.summary)
            if !explanation.steps.isEmpty {
                CalculationExplanationStepsView(steps: explanation.steps)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct CalculationExplanationStepsView: View {
    let steps: [CalculationExplanationStep]

    var body: some View {
        GroupBox {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                ForEach(steps) { step in
                    stepRow(step)
                    if step.id != steps.last?.id {
                        Divider()
                    }
                }
            }
        }
    }

    private func stepRow(_ step: CalculationExplanationStep) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            HStack(alignment: .firstTextBaseline) {
                Text(step.title)
                    .font(.headline)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer()
                if let value = step.value {
                    Text(valueWithUnit(value, unit: step.unit))
                        .monospacedDigit()
                }
            }
            if let formula = step.formulaReference, !formula.isEmpty {
                Text(formula)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let note = step.note, !note.isEmpty {
                Text(note)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func valueWithUnit(_ value: Double, unit: String?) -> String {
        let number = UiText.number(value)
        if let unit, !unit.isEmpty {
            return "\(number) \(unit)"
        }
        return number
    }
}
