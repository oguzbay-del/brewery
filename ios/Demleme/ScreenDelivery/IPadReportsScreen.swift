import SwiftUI

/// E26 / pane-rp — Business v2: server-provided metrics and report callbacks.
struct ReportsIPadScreen: View {
    let phase: ScreenDeliveryPhase<ReportScreenData>
    let onReport: (ReportAction) -> Void
    let onRetry: (() -> Void)?

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @SceneStorage("reports.period") private var selectedPeriod = ""

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    Picker(data.periodLabel, selection: $selectedPeriod) {
                        ForEach(data.periods, id: \.self) { period in
                            Text(period).tag(period)
                        }
                    }
                    .pickerStyle(.segmented)
                    LazyVGrid(
                        columns: [GridItem(.adaptive(minimum: 220), spacing: DemlemeMetric.space3)],
                        spacing: DemlemeMetric.space3
                    ) {
                        ForEach(data.metrics) { metric in
                            SummaryCard(
                                title: metric.title,
                                value: metric.value,
                                unit: metric.unit,
                                footnote: metric.footnote,
                                badge: metric.tone.map {
                                    StatusBadge(
                                        tone: $0.kitTone,
                                        label: metric.footnote,
                                        systemImage: DeliveryStatus.systemImage(for: $0)
                                    )
                                }
                            )
                            .accessibilityIdentifier("e26.metric.\(metric.id)")
                        }
                    }
                    if horizontalSizeClass != .compact {
                        reportActions(data)
                    }
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            }
            .background(DemlemeColor.bg)
            .navigationTitle(data.text.title)
            .task {
                if !data.periods.contains(selectedPeriod) {
                    selectedPeriod = data.periods.first ?? ""
                }
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e26.accessibilityIdentifier)
    }

    private func reportActions(_ data: ReportScreenData) -> some View {
        VStack(spacing: 0) {
            ForEach(data.actions) { action in
                Button {
                    onReport(action)
                } label: {
                    HStack {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(action.title).font(.headline)
                            Text(action.detail)
                                .font(.footnote)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                        Spacer()
                        Image(systemName: "chevron.forward")
                            .accessibilityHidden(true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(DemlemeMetric.space3)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("e26.action.\(action.id)")
                if action.id != data.actions.last?.id {
                    Divider()
                }
            }
        }
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg)
        )
    }
}
