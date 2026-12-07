import Foundation
import SwiftUI

// MARK: - Server response models

/// Mirrors the `recipe_version_calculation_explain` response of
/// `sunucu/crates/api/src/recipes.rs`. The view shows these values only.
/// The view does not calculate any value.
struct PhoneCalculationExplanation: Codable, Sendable, Equatable {
    let engineVersion: String
    let schemaVersion: Int
    let source: String
    let metrics: [PhoneMetricExplanation]

    enum CodingKeys: String, CodingKey {
        case engineVersion = "engine_version"
        case schemaVersion = "schema_version"
        case source
        case metrics
    }
}

/// One explained metric of the server response.
struct PhoneMetricExplanation: Codable, Sendable, Equatable {
    let metric: String
    let value: Double
    let unit: String
    let formula: PhoneFormulaRef
    let inputs: [PhoneExplanationInput]
    let steps: [PhoneExplanationStep]
    let warnings: [String]
}

/// The formula that produced a metric.
struct PhoneFormulaRef: Codable, Sendable, Equatable {
    let id: String
    let version: String
    let docRef: String?

    enum CodingKeys: String, CodingKey {
        case id
        case version
        case docRef = "doc_ref"
    }
}

/// One input that a formula used.
struct PhoneExplanationInput: Codable, Sendable, Equatable {
    let name: String
    let value: Double
    let unit: String
    let origin: String
}

/// One intermediate value of a metric.
struct PhoneExplanationStep: Codable, Sendable, Equatable {
    let label: String
    let value: Double
    let unit: String
    let contributions: [PhoneStepContribution]
}

/// One part of a step value.
struct PhoneStepContribution: Codable, Sendable, Equatable {
    let ref: String
    let value: Double
}

// MARK: - Compact presentation

extension PhoneCalculationExplanation {
    static func decode(from data: Data) throws -> PhoneCalculationExplanation {
        try JSONDecoder().decode(PhoneCalculationExplanation.self, from: data)
    }

    /// Builds the read-only compact sections. It copies the layout of
    /// `PhoneE01E11CompactView`. It adds no action.
    func compactSections() -> [PhoneCompactSection] {
        var sections: [PhoneCompactSection] = []
        sections.append(summarySection())
        for (index, metric) in metrics.enumerated() {
            sections.append(metricSection(metric, index: index))
        }
        return sections
    }

    private func summarySection() -> PhoneCompactSection {
        PhoneCompactSection(
            id: "calculation.summary",
            title: String(localized: "calculation.summary", defaultValue: "Summary"),
            fields: [
                PhoneCompactField(
                    id: "calculation.engine_version",
                    label: String(localized: "calculation.engine_version", defaultValue: "Engine version"),
                    value: engineVersion
                ),
                PhoneCompactField(
                    id: "calculation.schema_version",
                    label: String(localized: "calculation.schema_version", defaultValue: "Schema version"),
                    value: String(schemaVersion)
                ),
                PhoneCompactField(
                    id: "calculation.source",
                    label: String(localized: "calculation.source", defaultValue: "Source"),
                    value: source
                ),
            ]
        )
    }

    private func metricSection(_ metric: PhoneMetricExplanation, index: Int) -> PhoneCompactSection {
        var fields: [PhoneCompactField] = [
            PhoneCompactField(
                id: "metric.\(index).value",
                label: String(localized: "calculation.value", defaultValue: "Value"),
                value: "\(metric.value) \(metric.unit)"
            ),
            PhoneCompactField(
                id: "metric.\(index).formula",
                label: String(localized: "calculation.formula", defaultValue: "Formula"),
                value: metric.formula.displayText
            ),
        ]
        appendInputs(metric.inputs, index: index, to: &fields)
        appendSteps(metric.steps, index: index, to: &fields)
        appendWarnings(metric.warnings, index: index, to: &fields)
        return PhoneCompactSection(
            id: "metric.\(index)",
            title: Self.metricTitle(for: metric.metric),
            fields: fields
        )
    }

    private func appendInputs(
        _ inputs: [PhoneExplanationInput],
        index: Int,
        to fields: inout [PhoneCompactField]
    ) {
        for (inputIndex, input) in inputs.enumerated() {
            fields.append(
                PhoneCompactField(
                    id: "metric.\(index).input.\(inputIndex)",
                    label: input.name,
                    value: "\(input.value) \(input.unit) · \(input.origin)"
                )
            )
        }
    }

    private func appendSteps(
        _ steps: [PhoneExplanationStep],
        index: Int,
        to fields: inout [PhoneCompactField]
    ) {
        for (stepIndex, step) in steps.enumerated() {
            fields.append(
                PhoneCompactField(
                    id: "metric.\(index).step.\(stepIndex)",
                    label: step.label,
                    value: "\(step.value) \(step.unit)"
                )
            )
        }
    }

    private func appendWarnings(
        _ warnings: [String],
        index: Int,
        to fields: inout [PhoneCompactField]
    ) {
        for (warningIndex, warning) in warnings.enumerated() {
            fields.append(
                PhoneCompactField(
                    id: "metric.\(index).warning.\(warningIndex)",
                    label: String(localized: "calculation.warning", defaultValue: "Warning"),
                    value: warning
                )
            )
        }
    }

    private static func metricTitle(for metric: String) -> String {
        switch metric.lowercased() {
        case "ibu":
            return String(localized: "calculation.metric.ibu", defaultValue: "Bitterness")
        case "og":
            return String(localized: "calculation.metric.og", defaultValue: "Original gravity")
        case "fg":
            return String(localized: "calculation.metric.fg", defaultValue: "Final gravity")
        case "abv":
            return String(localized: "calculation.metric.abv", defaultValue: "Alcohol")
        case "color":
            return String(localized: "calculation.metric.color", defaultValue: "Colour")
        default:
            return metric
        }
    }
}

extension PhoneFormulaRef {
    var displayText: String {
        if let docRef, !docRef.isEmpty {
            return "\(id) v\(version) (\(docRef))"
        }
        return "\(id) v\(version)"
    }
}

// MARK: - View

/// Read-only compact view of the server calculation explanation for one recipe version.
/// It shows the server text and values only. It has no action button.
struct PhoneCalculationExplainView: View {
    let explanation: PhoneCalculationExplanation

    private let rootID = "phone.e51"

    private var sections: [PhoneCompactSection] {
        explanation.compactSections()
    }

    var body: some View {
        List {
            if sections.isEmpty {
                Text(String(localized: "calculation.empty", defaultValue: "No explanation yet"))
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                ForEach(sections) { section in
                    Section(header: Text(section.title)) {
                        ForEach(section.fields) { field in
                            LabeledContent(field.label) {
                                Text(field.value)
                                    .multilineTextAlignment(.trailing)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .accessibilityIdentifier("\(rootID).field.\(field.id)")
                        }
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(String(localized: "phone.e51.title", defaultValue: "Calculation"))
        .accessibilityIdentifier(rootID)
    }
}

#if DEBUG
extension PhoneCalculationExplanation {
    static var previewSample: PhoneCalculationExplanation {
        PhoneCalculationExplanation(
            engineVersion: "0.1.0",
            schemaVersion: 1,
            source: "engine",
            metrics: [
                PhoneMetricExplanation(
                    metric: "ibu",
                    value: 40,
                    unit: "IBU",
                    formula: PhoneFormulaRef(id: "ibu.tinseth", version: "1", docRef: "formuller/03"),
                    inputs: [
                        PhoneExplanationInput(
                            name: "boil_gravity_sg",
                            value: 1.05,
                            unit: "SG",
                            origin: "equipment"
                        )
                    ],
                    steps: [
                        PhoneExplanationStep(
                            label: "Hop addition 1",
                            value: 40,
                            unit: "IBU",
                            contributions: [
                                PhoneStepContribution(
                                    ref: "0192f1c07a3b70008000000000000011",
                                    value: 40
                                )
                            ]
                        )
                    ],
                    warnings: []
                )
            ]
        )
    }
}

#Preview("Phone E51 calculation · EN") {
    NavigationStack {
        PhoneCalculationExplainView(explanation: .previewSample)
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
