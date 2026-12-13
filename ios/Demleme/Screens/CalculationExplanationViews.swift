import SwiftUI

struct CalculationExplanationView: View {
    let explanation: CalculationExplanation

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                LabeledContent(ProductScreenCopy.text("result.engine"), value: explanation.engineVersion)
                LabeledContent(ProductScreenCopy.text("result.source"), value: explanation.source)
                LabeledContent("Schema", value: String(explanation.schemaVersion))
            }
            ForEach(explanation.metrics) { metric in
                CalculationExplanationMetricView(metric: metric)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct CalculationExplanationMetricView: View {
    let metric: CalculationExplanationMetric

    var body: some View {
        GroupBox {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                HStack(alignment: .firstTextBaseline) {
                    Text(metric.id.uppercased())
                        .font(.headline)
                    Spacer()
                    Text(valueWithUnit(metric.value, unit: metric.unit))
                        .monospacedDigit()
                }
                note(metric.formula)
                ForEach(metric.inputs) { input in
                    row(input.name, valueWithUnit(input.value, unit: input.unit), detail: input.origin)
                }
                ForEach(metric.steps) { step in
                    stepRow(step)
                }
                ForEach(metric.warnings, id: \.self) { warning in
                    note(warning)
                }
            }
        }
    }

    private func stepRow(_ step: CalculationExplanationStep) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            row(step.label, valueWithUnit(step.value, unit: step.unit), detail: nil)
            ForEach(step.contributions) { part in
                note("\(part.ref): \(UiText.number(part.value))")
            }
        }
    }

    private func row(_ title: String, _ value: String, detail: String?) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            HStack(alignment: .firstTextBaseline) {
                Text(title)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer()
                Text(value)
                    .monospacedDigit()
            }
            if let detail, !detail.isEmpty {
                note(detail)
            }
        }
    }

    private func note(_ text: String) -> some View {
        Text(text)
            .font(.footnote)
            .foregroundStyle(DemlemeColor.label2)
            .fixedSize(horizontal: false, vertical: true)
    }

    private func valueWithUnit(_ value: Double, unit: String) -> String {
        let number = UiText.number(value)
        return unit.isEmpty ? number : "\(number) \(unit)"
    }
}
