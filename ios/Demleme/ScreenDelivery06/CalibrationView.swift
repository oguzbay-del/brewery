import SwiftUI

struct CalibrationMetric: Identifiable, Sendable, Equatable {
    let id: String
    let title: DeliveryText
    let currentValue: String
    let observations: [String]
    let status: DeliveryText
    let included: Bool
    /// Label of `currentValue`; `nil` when the value is the profile value.
    var valueTitle: DeliveryText?
}

struct CalibrationSuggestion: Identifiable, Sendable, Equatable {
    let id: String
    let title: DeliveryText
    let summary: String
    let currentValue: String
    let suggestedValue: String
    let effects: [DeliveryLabelValue]
}

struct CalibrationScreenModel: Sendable, Equatable {
    let equipmentName: String
    let metrics: [CalibrationMetric]
    let suggestions: [CalibrationSuggestion]
}

struct CalibrationView: View {
    let model: CalibrationScreenModel
    let canWrite: Bool
    let copy: Copy
    let apply: (CalibrationSuggestion) -> Void
    let ignore: (CalibrationSuggestion) -> Void

    struct Copy: Sendable {
        let title = DeliveryText(key: "calibration.title", fallback: "Calibration")
        let history = DeliveryText(key: "calibration.history", fallback: "Recent batches")
        let current = DeliveryText(key: "calibration.current", fallback: "Profile")
        let suggestion = DeliveryText(key: "calibration.suggestion", fallback: "Suggestion")
        let apply = DeliveryText(key: "calibration.apply", fallback: "Update profile")
        let ignore = DeliveryText(key: "calibration.ignore", fallback: "Ignore")
        let loading = DeliveryText(key: "calibration.loading", fallback: "Loading the profile")
        let empty = DeliveryText(key: "calibration.empty", fallback: "No calibration suggestion")
        let failure = DeliveryText(key: "calibration.failed", fallback: "The profile did not load")
        var rule = DeliveryText(
            key: "calibration.approval_rule",
            fallback: "Only the server can apply a suggestion. The equipment profile changes after approval."
        )
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e54") {
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space6) {
                    Text(model.equipmentName)
                        .font(.title2.bold())
                        .fixedSize(horizontal: false, vertical: true)
                    metricSection
                    if !model.suggestions.isEmpty {
                        suggestionSection
                    }
                    Callout(tone: .info, title: copy.rule.localized())
                }
            }
        }
    }

    private var metricSection: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(copy.history.localized())
                .font(.headline)
            ForEach(model.metrics) { metric in
                VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(metric.title.localized())
                            .font(.headline)
                        Spacer(minLength: 0)
                        Text(metric.status.localized())
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(metric.included ? DemlemeColor.label2 : DemlemeColor.yellow)
                    }
                    LabeledContent((metric.valueTitle ?? copy.current).localized(), value: metric.currentValue)
                    DeliveryObservationStrip(values: metric.observations, included: metric.included)
                }
                .padding(DemlemeMetric.space3)
                .background(
                    DemlemeColor.card,
                    in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                )
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("e54.metric.\(metric.id)")
            }
        }
    }

    private var suggestionSection: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(copy.suggestion.localized())
                .font(.headline)
            ForEach(model.suggestions) { suggestion in
                VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                    Text(suggestion.title.localized())
                        .font(.title3.weight(.semibold))
                    Text(suggestion.summary)
                        .font(.body)
                        .foregroundStyle(DemlemeColor.label2)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: DemlemeMetric.space4) {
                        DeliveryValueColumn(title: copy.current, value: suggestion.currentValue)
                        DeliveryValueColumn(title: copy.suggestion, value: suggestion.suggestedValue)
                    }
                    DeliveryFieldGrid(fields: suggestion.effects)
                    HStack {
                        Button(copy.ignore.localized()) { ignore(suggestion) }
                            .buttonStyle(.gristoraSecondary)
                            .disabled(!canWrite)
                        Button(copy.apply.localized()) { apply(suggestion) }
                            .buttonStyle(.gristoraPrimary)
                            .disabled(!canWrite)
                    }
                    .accessibilityElement(children: .contain)
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(
                    DemlemeColor.card,
                    in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
                )
                .accessibilityIdentifier("e54.suggestion.\(suggestion.id)")
            }
        }
    }
}

/// The store-driven E54 screen. It shows the state of the server request.
struct CalibrationScreen: View {
    @State private var store: CalibrationStore
    private let copy: CalibrationView.Copy

    init(store: CalibrationStore, copy: CalibrationView.Copy = .init()) {
        _store = State(initialValue: store)
        self.copy = copy
    }

    var body: some View {
        DeliveryStateView(
            state: store.phase,
            loading: copy.loading,
            empty: copy.empty,
            failure: copy.failure
        ) { snapshot in
            CalibrationView(
                model: snapshot.model,
                canWrite: store.canWrite,
                copy: copy,
                apply: { suggestion in
                    Task { await store.apply(suggestion) }
                },
                ignore: { suggestion in
                    store.ignore(suggestion)
                }
            )
        }
        .task {
            if case .loading = store.phase {
                await store.load()
            }
        }
    }
}

struct DeliveryValueColumn: View {
    let title: DeliveryText
    let value: String

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(title.localized())
                .font(.caption)
                .foregroundStyle(DemlemeColor.label2)
            Text(value)
                .font(.title3.weight(.semibold))
                .monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct DeliveryObservationStrip: View {
    let values: [String]
    let included: Bool

    var body: some View {
        HStack(spacing: DemlemeMetric.space2) {
            ForEach(Array(values.enumerated()), id: \.offset) { _, value in
                Text(value)
                    .font(.footnote)
                    .monospacedDigit()
                    .padding(.horizontal, DemlemeMetric.space2)
                    .padding(.vertical, DemlemeMetric.space1)
                    .background(DemlemeColor.fill, in: Capsule())
            }
        }
        .opacity(included ? 1 : 0.65)
        .accessibilityElement(children: .combine)
    }
}

#if DEBUG
#Preview("E54 · iPad portrait") {
    let metric = CalibrationMetric(
        id: "loss",
        title: DeliveryText(key: "calibration.loss", fallback: "Trub and dead-volume loss"),
        currentValue: "1.0 L",
        observations: ["1.1", "1.4", "1.3", "1.5"],
        status: DeliveryText(key: "calibration.suggested", fallback: "Suggestion ready"),
        included: true
    )
    let suggestion = CalibrationSuggestion(
        id: "loss",
        title: metric.title,
        summary: "The server found a consistent difference in the last three approved batches.",
        currentValue: "1.0 L",
        suggestedValue: "1.4 L",
        effects: []
    )
    NavigationStack {
        CalibrationView(
            model: CalibrationScreenModel(
                equipmentName: "30 L all-in-one",
                metrics: [metric],
                suggestions: [suggestion]
            ),
            canWrite: true,
            copy: .init(),
            apply: { _ in },
            ignore: { _ in }
        )
    }
}
#endif
