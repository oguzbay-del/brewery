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
            }
        }
    }

    private func valueWithUnit(_ value: Double, unit: String) -> String {
        let number = value.formatted(.number.precision(.fractionLength(metric.precision)))
        return unit.isEmpty ? number : "\(number) \(unit)"
    }
}
