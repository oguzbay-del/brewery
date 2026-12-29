import SwiftUI

struct IPadE38StyleGuideView: View {
    @State private var store: IPadE38StyleGuideStore

    private static let metricOrder = ["og", "fg", "abv", "ibu", "srm"]
    private static let columnWidth = DemlemeMetric.tapMin * 2...DemlemeMetric.sidebarMin

    init(store: IPadE38StyleGuideStore) {
        _store = State(initialValue: store)
    }

    var body: some View {
        content
            .navigationTitle(Text(UiText.text(E38Key.title)))
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .comparison:
            comparisonView
        case .loading:
            loadingView
        case let .guides(guides):
            guidesView(guides)
        case let .guide(detail):
            guideView(detail)
        case .permission:
            messageView(titleKey: E38Key.accessTitle)
        case .failed:
            messageView(titleKey: E38Key.errorTitle)
        }
    }

    // MARK: Comparison

    private var comparisonView: some View {
        ScrollView([.horizontal, .vertical]) {
            Grid(
                alignment: .topLeading,
                horizontalSpacing: DemlemeMetric.space5,
                verticalSpacing: DemlemeMetric.space3
            ) {
                GridRow {
                    headerCell(E38Key.metricHeader, Self.columnWidth)
                    headerCell(E38Key.recipeHeader, Self.columnWidth)
                    guideHeader(store.left, side: .left)
                    guideHeader(store.right, side: .right)
                }
                ForEach(metricKeys, id: \.self) { key in
                    GridRow {
                        Text(UiText.text(E38Key.metric(key)))
                            .font(.subheadline.weight(.semibold))
                            .e38Column(Self.columnWidth)
                        Text(recipeValue(key))
                            .font(.callout)
                            .e38Column(Self.columnWidth)
                        guideCell(store.left?.fit, key: key)
                        guideCell(store.right?.fit, key: key)
                    }
                }
            }
            .padding(DemlemeMetric.space5)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(DemlemeColor.bg)
    }

    private var metricKeys: [String] {
        var keys = Set<String>()
        for column in [store.left, store.right] {
            column?.fit.metrics.forEach { keys.insert($0.key) }
        }
        let known = Self.metricOrder.filter { keys.contains($0) }
        return known + keys.subtracting(Self.metricOrder).sorted()
    }

    private func headerCell(_ key: String, _ width: ClosedRange<CGFloat>) -> some View {
        Text(UiText.text(key))
            .font(.caption.weight(.semibold))
            .foregroundStyle(DemlemeColor.label2)
            .e38Column(width)
    }

    @ViewBuilder
    private func guideHeader(_ column: IPadStyleColumn?, side: IPadStyleSide) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            if let column {
                Text(column.selection.guideTitle)
                    .font(.subheadline.weight(.semibold))
                    .fixedSize(horizontal: false, vertical: true)
                Text(column.selection.styleTitle)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
                Button {
                    store.clear(side: side)
                } label: {
                    Text(UiText.text(E38Key.clearGuide))
                        .font(.caption)
                }
                .buttonStyle(.borderless)
            } else {
                Button {
                    Task { await store.beginPick(side: side) }
                } label: {
                    Text(UiText.text(E38Key.chooseGuide))
                        .fixedSize(horizontal: false, vertical: true)
                }
                .buttonStyle(.borderless)
            }
        }
        .e38Column(Self.columnWidth)
    }

    private func recipeValue(_ key: String) -> String {
        for column in [store.left, store.right] {
            if let metric = column?.fit.metrics.first(where: { $0.key == key }) {
                return format(metric.value)
            }
        }
        return UiText.text(E38Key.missing)
    }

    @ViewBuilder
    private func guideCell(_ fit: IPadStyleFit?, key: String) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            if let metric = fit?.metrics.first(where: { $0.key == key }) {
                statusBadge(metric.status)
                Text(rangeText(metric))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Text(UiText.text(E38Key.missing))
                    .font(.callout)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .e38Column(Self.columnWidth)
    }

    private func statusBadge(_ status: IPadStyleFitStatus) -> some View {
        StatusBadge(
            tone: Self.tone(status),
            label: UiText.text(E38Key.status(status)),
            systemImage: Self.systemImage(status)
        )
    }

    private func rangeText(_ metric: IPadStyleFitMetric) -> String {
        format(metric.min) + " - " + format(metric.max)
    }

    private func format(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(0...3)))
    }

    /// Color shows a deviation only. A value in the range stays neutral.
    static func tone(_ status: IPadStyleFitStatus) -> GristoraTone {
        switch status {
        case .below, .above: .warning
        case .within, .unknown: .neutral
        }
    }

    static func systemImage(_ status: IPadStyleFitStatus) -> String {
        switch status {
        case .below: "arrow.down.circle.fill"
        case .within: "checkmark.circle"
        case .above: "arrow.up.circle.fill"
        case .unknown: "questionmark.circle"
        }
    }

    // MARK: Picker

    private func guidesView(_ guides: [IPadStyleGuideSummary]) -> some View {
        List {
            Section {
                if guides.isEmpty {
                    Text(UiText.text(E38Key.emptyGuides))
                        .foregroundStyle(DemlemeColor.label2)
                } else {
                    ForEach(guides) { guide in
                        Button {
                            Task { await store.openGuide(guide) }
                        } label: {
                            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                                Text(guide.title)
                                    .font(.headline)
                                if let detail = guide.detail {
                                    Text(detail)
                                        .font(.subheadline)
                                        .foregroundStyle(DemlemeColor.label2)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            } header: {
                Text(UiText.text(pickerTitleKey))
            }
            Section {
                Button {
                    store.cancelPick()
                } label: {
                    Text(UiText.text(E38Key.cancel))
                }
            }
        }
    }

    private func guideView(_ detail: IPadStyleGuideDetail) -> some View {
        List {
            Section {
                if detail.styles.isEmpty {
                    Text(UiText.text(E38Key.emptyStyles))
                        .foregroundStyle(DemlemeColor.label2)
                } else {
                    ForEach(detail.styles) { style in
                        Button {
                            Task { await store.selectStyle(style) }
                        } label: {
                            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                                Text(style.title)
                                if let category = style.category {
                                    Text(category)
                                        .font(.caption)
                                        .foregroundStyle(DemlemeColor.label2)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            } header: {
                Text(detail.title)
            }
            Section {
                Button {
                    store.backToGuides()
                } label: {
                    Text(UiText.text(E38Key.chooseGuide))
                }
            }
        }
    }
}

private extension IPadE38StyleGuideView {
    private var pickerTitleKey: String {
        store.pendingSide == .left ? E38Key.firstGuide : E38Key.secondGuide
    }

    // MARK: State screens

    private var loadingView: some View {
        ProgressView(UiText.text("daily.loading"))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func messageView(titleKey: String) -> some View {
        VStack(spacing: DemlemeMetric.space3) {
            Text(UiText.text(titleKey))
                .font(.headline)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            Button {
                Task { await store.retryLastAction() }
            } label: {
                Text(UiText.text(E38Key.retry))
            }
            .buttonStyle(.gristoraPrimary)
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

private extension View {
    func e38Column(_ width: ClosedRange<CGFloat>) -> some View {
        frame(minWidth: width.lowerBound, maxWidth: width.upperBound, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
    }
}

private enum E38Key {
    static let title = "style_comparison.title"
    static let metricHeader = "style_comparison.metric"
    static let recipeHeader = "style_comparison.recipe"
    static let chooseGuide = "style_comparison.choose_guide"
    static let firstGuide = "style_comparison.first_guide"
    static let secondGuide = "style_comparison.second_guide"
    static let emptyGuides = "style_comparison.empty_guides"
    static let emptyStyles = "style_comparison.empty_styles"
    static let missing = "style_comparison.missing"
    static let errorTitle = "style_comparison.error"
    static let accessTitle = "style_comparison.access"
    static let retry = "style_comparison.retry"
    static let cancel = "style_comparison.cancel"
    static let clearGuide = "style_comparison.clear_guide"

    static func metric(_ key: String) -> String {
        switch key {
        case "srm":
            return "style_comparison.metric_color"
        default:
            return "style_comparison.metric_" + key
        }
    }

    static func status(_ status: IPadStyleFitStatus) -> String {
        "style_comparison.status_" + status.rawValue
    }
}
