import SwiftUI
import UIKit

/// The yeast starter panel of E13 (`pane-mm`).
struct IPadE13StarterView: View {
    let store: IPadE13StarterStore

    @State private var draft = IPadE13StarterDraft()
    @State private var isInvalid = false
    @State private var query = ""
    /// The chosen yeast stays in the picker when a new search does not find it.
    @State private var chosen: IPadE13Yeast?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text(Self.text("title"))
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                content
                result
            }
            .padding(DemlemeMetric.space4)
        }
        .task(id: query) {
            // A short wait, so each typed letter does not start a request.
            if !query.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
            guard !Task.isCancelled else { return }
            await store.loadYeasts(query: query)
        }
        .onChange(of: draft) { _, _ in store.invalidate() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.yeasts {
        case .loading:
            ProgressView(UiText.text("daily.loading"))
        case .denied:
            Callout(tone: .error, title: Self.text("denied"))
        case .failed:
            Callout(
                tone: .error,
                title: Self.text("yeasts_failed"),
                action: CalloutAction(title: IPadText.state("retry")) {
                    Task { await store.loadYeasts(query: query) }
                }
            )
        case let .ready(yeasts):
            field(Self.text("search"), text: $query, id: "search", keyboard: .default)
            if yeasts.isEmpty {
                Callout(tone: .info, title: Self.text("no_yeasts"))
            }
            form(IPadE13StarterStore.options(yeasts, chosen: chosen))
        }
    }

    private func form(_ yeasts: [IPadE13Yeast]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Picker(Self.text("yeast"), selection: yeastSelection(yeasts)) {
                Text(Self.text("choose_yeast")).tag("")
                ForEach(yeasts) { Text($0.label).tag($0.id) }
            }
            .pickerStyle(.menu)
            .frame(minHeight: 44)
            .accessibilityIdentifier("e13.starter.yeast")
            field(Self.text("packs"), text: $draft.packs, id: "packs", keyboard: .numberPad)
            if draft.needsCells {
                field(
                    "\(UiText.fieldLabel(.yeastCellsPerPackBillion)) (\(Self.text("billion")))",
                    text: $draft.cellsPerPack,
                    id: "cells_per_pack"
                )
            }
            DatePicker(Self.text("packaged_on"), selection: $draft.packagedOn, displayedComponents: .date)
                .frame(minHeight: 44)
            Picker(Self.text("method"), selection: $draft.method) {
                ForEach(Components.Schemas.StarterMethod.allCases, id: \.self) { method in
                    Text(Self.text("method.\(method.rawValue)")).tag(method)
                }
            }
            .pickerStyle(.menu)
            .frame(minHeight: 44)
            field(Self.text("volume"), text: $draft.volume, id: "volume")
            field(Self.text("og"), text: $draft.og, id: "og")
            field(Self.text("target_cells"), text: $draft.targetCells, id: "target_cells")
            if isInvalid {
                Callout(tone: .error, title: Self.text("invalid"))
            }
            Button(Self.text("calculate"), action: calculate)
                .buttonStyle(.gristoraPrimary)
                .disabled(store.result == .calculating)
                .accessibilityIdentifier("e13.starter.calculate")
        }
    }

    private func yeastSelection(_ yeasts: [IPadE13Yeast]) -> Binding<String> {
        Binding(
            get: { draft.yeastID },
            set: { id in
                chosen = yeasts.first { $0.id == id }
                draft.choose(chosen)
            }
        )
    }

    private func field(
        _ label: String,
        text: Binding<String>,
        id: String,
        keyboard: UIKeyboardType = .decimalPad
    ) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            TextField(label, text: text)
                .keyboardType(keyboard)
                .textFieldStyle(.roundedBorder)
                .frame(minHeight: 44)
                .accessibilityLabel(label)
                .accessibilityIdentifier("e13.starter.\(id)")
        }
    }

    @ViewBuilder
    private var result: some View {
        switch store.result {
        case .idle: EmptyView()
        case .calculating: ProgressView(UiText.text("daily.loading"))
        case .denied: Callout(tone: .error, title: Self.text("denied"))
        case .invalid: Callout(tone: .error, title: Self.text("invalid"))
        case .noCellCount: Callout(tone: .error, title: Self.text("no_cell_count"))
        case .failed: Callout(tone: .error, title: Self.text("failed"))
        case let .ready(plan): planView(plan)
        }
    }

    private func planView(_ plan: IPadE13StarterPlan) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            ForEach(plan.warnings, id: \.self) { code in
                Callout(tone: .warning, title: Self.text("warning.\(code)"))
            }
            SummaryCard(title: Self.text("viability"), value: UiText.number(plan.viabilityPct), unit: "%")
            SummaryCard(
                title: Self.text("required_cells"),
                value: UiText.number(plan.requiredCellsBillion),
                unit: Self.text("billion")
            )
            SummaryCard(title: Self.text("total_dme"), value: UiText.number(plan.totalDmeG), unit: "g")
            ForEach(Array(plan.steps.enumerated()), id: \.offset) { index, step in
                SummaryCard(
                    title: UiText.text("e13.starter.step", ["number": String(index + 1)]),
                    value: UiText.number(step.volumeL),
                    unit: "L",
                    footnote: "DME \(UiText.number(step.dmeG)) g · "
                        + "\(UiText.number(step.cellsBillion)) \(Self.text("billion"))"
                )
            }
        }
        .accessibilityIdentifier("e13.starter.plan")
    }

    private func calculate() {
        guard let request = draft.request() else {
            isInvalid = true
            return
        }
        isInvalid = false
        Task { await store.calculate(request) }
    }

    private static func text(_ key: String) -> String {
        UiText.text("e13.starter.\(key)")
    }
}
