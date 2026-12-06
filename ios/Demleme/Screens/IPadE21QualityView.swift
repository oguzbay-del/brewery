import SwiftUI

struct IPadE21QualityView: View {
    @State private var store: IPadE21QualityStore

    init(batchID: String, service: any IPadE21QualityService) {
        _store = State(initialValue: IPadE21QualityStore(batchID: batchID, service: service))
    }

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(DemlemeColor.bg)
            .navigationTitle(qualityText("e21.quality.title"))
            .accessibilityIdentifier("e21.quality")
            .task { await store.load() }
    }

    @ViewBuilder
    private var content: some View {
        if store.permissionDenied {
            StateView(
                kind: .permission,
                title: qualityText("e21.quality.permission.title"),
                message: qualityText("e21.quality.permission.message")
            )
        } else {
            switch store.state {
            case .loading:
                StateView(kind: .loading, title: qualityText("e21.quality.loading"))
            case .empty:
                StateView(
                    kind: .empty,
                    title: qualityText("e21.quality.empty.title"),
                    message: qualityText("e21.quality.empty.message"),
                    actionTitle: qualityText("e21.quality.action.retry"),
                    action: { Task { await store.load() } }
                )
            case let .failed(requestID):
                StateView(
                    kind: .error,
                    title: qualityText("e21.quality.failed.title"),
                    message: failedMessage(requestID),
                    actionTitle: qualityText("e21.quality.action.retry"),
                    action: { Task { await store.load() } }
                )
            case let .ready(overview):
                QualityDetail(store: store, overview: overview)
            }
        }
    }

    private func failedMessage(_ requestID: String?) -> String {
        let base = qualityText("e21.quality.failed.message")
        guard let requestID else { return base }
        return "\(base) (\(requestID))"
    }
}

private struct QualityDetail: View {
    let store: IPadE21QualityStore
    let overview: QualityOverview

    @State private var resultFields: [DeliveryEditableField] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                releaseSummary
                if !overview.specification.isEmpty {
                    section(title: qualityText("e21.quality.specification.title")) {
                        DeliveryFieldGrid(fields: specificationFields)
                    }
                }
                if !resultFields.isEmpty {
                    section(title: qualityText("e21.quality.results.title")) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                            DeliveryEditGrid(fields: $resultFields)
                            Button(qualityText("e21.quality.action.save")) {
                                Task { await store.saveResults(inputs()) }
                            }
                            .buttonStyle(.borderedProminent)
                            .accessibilityIdentifier("e21.quality.save")
                        }
                    }
                }
                releaseActions
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .frame(maxWidth: .infinity, alignment: .center)
        }
        .onAppear(perform: syncFields)
        .onChange(of: overview) { _, _ in syncFields() }
    }

    private var releaseSummary: some View {
        HStack(spacing: DemlemeMetric.space2) {
            Text(qualityText("e21.quality.release.title"))
                .font(.headline)
            Text(releaseStateText)
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private var releaseActions: some View {
        Button(qualityText("e21.quality.action.release")) {
            Task { await store.release() }
        }
        .buttonStyle(.borderedProminent)
        .disabled(overview.release?.state == "released")
        .accessibilityIdentifier("e21.quality.release")
    }

    private var releaseStateText: String {
        guard let release = overview.release else {
            return qualityText("e21.quality.release.state.pending")
        }
        return qualityText("e21.quality.release.state.\(release.state)")
    }

    private var specificationFields: [DeliveryLabelValue] {
        overview.specification.map { metric in
            DeliveryLabelValue(
                id: metric.metric,
                label: DeliveryText(key: "e21.quality.metric.\(metric.metric)", fallback: ""),
                value: specificationValue(metric),
                unit: metric.unit
            )
        }
    }

    private func section<Content: View>(
        title: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(title)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func specificationValue(_ metric: QualityMetric) -> String {
        let minimum = metric.minimum.map(formatDecimal)
        let maximum = metric.maximum.map(formatDecimal)
        switch (minimum, maximum) {
        case let (lower?, upper?):
            return "\(lower)–\(upper)"
        case let (lower?, nil):
            return "≥ \(lower)"
        case let (nil, upper?):
            return "≤ \(upper)"
        case (nil, nil):
            return metric.target.map(formatDecimal) ?? "—"
        }
    }

    private func syncFields() {
        resultFields = overview.results.map { result in
            DeliveryEditableField(
                id: result.metric,
                label: DeliveryText(key: "e21.quality.metric.\(result.metric)", fallback: ""),
                value: result.value.map(formatDecimal) ?? "",
                unit: result.unit
            )
        }
    }

    private func inputs() -> [QualityResultInput] {
        resultFields.compactMap { field in
            guard let value = parseDecimal(field.value) else { return nil }
            return QualityResultInput(metric: field.id, value: value)
        }
    }
}

private func formatDecimal(_ value: Double) -> String {
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    formatter.locale = .current
    formatter.usesGroupingSeparator = false
    formatter.minimumFractionDigits = 0
    formatter.maximumFractionDigits = 3
    return formatter.string(from: NSNumber(value: value)) ?? String(value)
}

private func parseDecimal(_ text: String) -> Double? {
    let formatter = NumberFormatter()
    formatter.numberStyle = .decimal
    formatter.locale = .current
    return formatter.number(from: text)?.doubleValue
}

private func qualityText(_ key: String) -> String {
    DeliveryText(key: key, fallback: "").localized()
}
