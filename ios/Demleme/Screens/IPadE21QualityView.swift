import SwiftUI

struct IPadE21QualityView: View {
    @State private var store: IPadE21QualityStore
    @State private var specs: IPadE21SpecStore

    init(batchID: String, service: any IPadE21QualityService, specService: any IPadE21SpecService) {
        _store = State(initialValue: IPadE21QualityStore(batchID: batchID, service: service))
        _specs = State(initialValue: IPadE21SpecStore(batchID: batchID, service: specService))
    }

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(DemlemeColor.bg)
            .navigationTitle(qualityText("e21.quality.title"))
            .accessibilityIdentifier("e21.quality")
            .task { await store.load() }
            .task { await specs.load() }
        .newRetryDraft("batchquality_release")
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
                // A recipe without ranges and results still takes its first target range.
                if specs.ranges != nil || specs.loadFailed, let overview = store.emptyOverview {
                    QualityDetail(store: store, specs: specs, overview: overview)
                } else {
                    StateView(
                        kind: .empty,
                        title: qualityText("e21.quality.empty.title"),
                        message: qualityText("e21.quality.empty.message"),
                        actionTitle: qualityText("e21.quality.action.retry"),
                        action: { Task { await store.load() } }
                    )
                }
            case let .failed(requestID):
                StateView(
                    kind: .error,
                    title: qualityText("e21.quality.failed.title"),
                    message: failedMessage(requestID),
                    actionTitle: qualityText("e21.quality.action.retry"),
                    action: { Task { await store.load() } }
                )
            case let .ready(overview):
                QualityDetail(store: store, specs: specs, overview: overview)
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
    let specs: IPadE21SpecStore
    let overview: QualityOverview

    @State private var resultFields: [DeliveryEditableField] = []
    @State private var inputError: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                releaseSummary
                if let key = specs.noticeKey {
                    Callout(tone: .warning, title: UiText.text(key))
                }
                if specs.loadFailed {
                    Callout(
                        tone: .warning,
                        title: UiText.text("e21.quality.spec.load_failed"),
                        action: CalloutAction(title: qualityText("e21.quality.action.retry")) {
                            Task { await specs.load() }
                        }
                    )
                }
                if let ranges = specs.ranges {
                    section(title: qualityText("e21.quality.specification.title")) {
                        IPadE21SpecSection(store: specs, specs: ranges.specs) { await store.refresh() }
                    }
                } else if !overview.limits.isEmpty {
                    section(title: qualityText("e21.quality.specification.title")) {
                        DeliveryFieldGrid(fields: specificationFields)
                    }
                }
                if !resultFields.isEmpty {
                    section(title: qualityText("e21.quality.results.title")) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                            DeliveryEditGrid(fields: $resultFields)
                            if let inputError {
                                Callout(tone: .error, title: inputError)
                            }
                            Button(qualityText("e21.quality.action.save")) {
                                save()
                            }
                            .buttonStyle(.gristoraSecondary)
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
        .onAppear { syncFields() }
        .onChange(of: overview) { old, _ in syncFields(previous: old) }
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
        .buttonStyle(.gristoraPrimary)
        .disabled(overview.releaseState == "released" || overview.hasFailedResult)
        .accessibilityIdentifier("e21.quality.release")
    }

    private var releaseStateText: String {
        qualityText("e21.quality.release.state.\(overview.releaseState)")
    }

    private var specificationFields: [DeliveryLabelValue] {
        overview.limits.map { limit in
            DeliveryLabelValue(
                id: limit.parameter,
                label: DeliveryText(key: "e21.quality.metric.\(limit.parameter)", fallback: ""),
                value: limitValue(limit),
                unit: limit.unit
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

    private func limitValue(_ limit: QualityLimit) -> String {
        switch (limit.minimum.map(formatDecimal), limit.maximum.map(formatDecimal)) {
        case let (lower?, upper?):
            return "\(lower)–\(upper)"
        case let (lower?, nil):
            return "≥ \(lower)"
        case let (nil, upper?):
            return "≤ \(upper)"
        case (nil, nil):
            return "—"
        }
    }

    private var parameters: [(parameter: String, unit: String)] {
        var seen = Set<String>()
        let all = overview.limits.map { ($0.parameter, $0.unit) }
            + overview.results.map { ($0.parameter, $0.unit) }
        return all.filter { seen.insert($0.0).inserted }
    }

    /// A value that the user typed and did not save stays after a reload, for example after a
    /// change of a target range.
    private func syncFields(previous: QualityOverview? = nil) {
        resultFields = parameters.map { item in
            let current = overview.results.first { $0.parameter == item.parameter }
            let old = previous?.results.first { $0.parameter == item.parameter }
            let typed = resultFields.first { $0.id == item.parameter }?.value
            let edited = previous != nil && typed != nil && typed != (old.map { formatDecimal($0.value) } ?? "")
            return DeliveryEditableField(
                id: item.parameter,
                label: DeliveryText(key: "e21.quality.metric.\(item.parameter)", fallback: ""),
                value: edited ? typed ?? "" : current.map { formatDecimal($0.value) } ?? "",
                unit: item.unit
            )
        }
    }

    private func save() {
        if let field = resultFields.first(where: { isUnreadable($0) }) {
            inputError = DailyInput.invalidMessage(field.label.localized())
            return
        }
        inputError = nil
        Task { await store.saveResults(inputs()) }
    }

    private func isUnreadable(_ field: DeliveryEditableField) -> Bool {
        !field.value.trimmingCharacters(in: .whitespaces).isEmpty
            && IPadE21QualityInput.value(field.value, parameter: field.id) == nil
    }

    /// Sends only values that the brewer changed or added. Each one supersedes the old result.
    private func inputs() -> [QualityResultInput] {
        resultFields.compactMap { field in
            guard let value = IPadE21QualityInput.value(field.value, parameter: field.id), let unit = field.unit
            else { return nil }
            let current = overview.results.first { $0.parameter == field.id }?.value
            guard current != value else { return nil }
            return QualityResultInput(parameter: field.id, value: value, unit: unit)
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

/// Reads a typed result. Gravity and pH accept each decimal mark; the other parameters are
/// amounts and refuse a grouped number.
enum IPadE21QualityInput {
    static func value(_ text: String, parameter: String, locale: Locale = .current) -> Double? {
        ["og", "fg", "ph"].contains(parameter)
            ? DailyInput.number(text)
            : DailyInput.amount(text, locale: locale)
    }
}

private func qualityText(_ key: String) -> String {
    DeliveryText(key: key, fallback: "").localized()
}
