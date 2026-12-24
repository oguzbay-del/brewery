import SwiftUI

/// Text for screen E15. The key strings are the catalog contract for E15 (see #849).
/// Every key has a fallback, so the screen never shows a key.
enum E15Text {
    case title
    case loading
    case emptyTitle
    case emptyMessage
    case permissionTitle
    case permissionMessage
    case errorTitle
    case unavailableMessage
    case requestMessage
    case retry
    case plan
    case difference
    case steps
    case noValue

    var key: String {
        switch self {
        case .title: "ipad.e15.title"
        case .loading: "ipad.e15.loading"
        case .emptyTitle: "ipad.e15.empty.title"
        case .emptyMessage: "ipad.e15.empty.message"
        case .permissionTitle: "ipad.e15.permission.title"
        case .permissionMessage: "ipad.e15.permission.message"
        case .errorTitle: "ipad.e15.error.title"
        case .unavailableMessage: "ipad.e15.error.unavailable"
        case .requestMessage: "ipad.e15.error.request"
        case .retry: "ipad.e15.retry"
        case .plan: "ipad.e15.plan"
        case .difference: "ipad.e15.difference"
        case .steps: "ipad.e15.steps"
        case .noValue: "ipad.e15.no_value"
        }
    }

    var fallback: String {
        switch self {
        case .title: "Batch summary"
        case .loading: "Loading the batch summary"
        case .emptyTitle: "No summary for this batch"
        case .emptyMessage: "The server sent no plan value, no actual value and no step count for this batch."
        case .permissionTitle: "This batch is not open"
        case .permissionMessage: "Sign in with a workspace account and try again."
        case .errorTitle: "The summary did not load"
        case .unavailableMessage: "The server is not available. Try again."
        case .requestMessage: "The request failed. Try again."
        case .retry: "Try again"
        case .plan: "Plan"
        case .difference: "Difference"
        case .steps: "Steps done"
        case .noValue: "—"
        }
    }

    var value: String {
        UiText.text(key, fallback: fallback)
    }

    static func title(for failure: IPadE15BatchSummaryFailure) -> String {
        failure.isPermission ? permissionTitle.value : errorTitle.value
    }

    static func message(for failure: IPadE15BatchSummaryFailure) -> String {
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace: permissionMessage.value
        case .unavailable: unavailableMessage.value
        case .request: requestMessage.value
        }
    }
}

struct IPadE15BatchSummaryView: View {
    @State private var store: IPadE15BatchSummaryStore
    /// `nil` hides the tank section.
    private let placement: (any TankPlacementService)?
    /// `nil` hides "brew again", "add photo" and "make draft change".
    private let followUp: IPadE15FollowUp?

    init(
        service: any IPadE15BatchSummaryService,
        batchID: String,
        placement: (any TankPlacementService)? = nil,
        followUp: IPadE15FollowUp? = nil
    ) {
        _store = State(initialValue: IPadE15BatchSummaryStore(service: service, batchID: batchID))
        self.placement = placement
        self.followUp = followUp
    }

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(DemlemeColor.bg)
            .navigationTitle(E15Text.title.value)
            .task { await store.loadIfNeeded() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            StateView(kind: .loading, title: E15Text.loading.value)
        case .empty:
            StateView(
                kind: .empty,
                title: E15Text.emptyTitle.value,
                message: E15Text.emptyMessage.value,
                actionTitle: E15Text.retry.value,
                action: { Task { await store.reload() } }
            )
        case .failed(let failure):
            StateView(
                kind: failure.isPermission ? .permission : .error,
                title: E15Text.title(for: failure),
                message: E15Text.message(for: failure),
                actionTitle: E15Text.retry.value,
                action: { Task { await store.reload() } }
            )
        case .ready(let summary):
            summaryContent(summary)
        }
    }

    private func summaryContent(_ summary: IPadE15BatchSummary) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                header(summary)
                LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                    ForEach(summary.metrics) { metric in
                        SummaryCard(
                            title: metricTitle(metric),
                            value: valueText(metric),
                            unit: UiText.unitSymbol(metric.unitCode),
                            footnote: footnote(metric)
                        )
                        .accessibilityIdentifier("e15.metric.\(metric.id)")
                    }
                    if let steps = summary.steps {
                        SummaryCard(
                            title: E15Text.steps.value,
                            value: "\(steps.done) / \(steps.total)",
                            unit: "",
                            footnote: nil
                        )
                        .accessibilityIdentifier("e15.steps")
                    }
                }
                if let placement, TankPlacementView.isOffered(stage: summary.stage) {
                    TankPlacementView(service: placement, batchID: summary.batchID)
                        .id(summary.batchID)
                }
                IPadE15BatchActionsView(store: store, summary: summary)
                if let followUp {
                    IPadE15FollowUpView(followUp: followUp, summary: summary)
                        .id(summary.batchID)
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityIdentifier("e15.summary")
    }

    private func header(_ summary: IPadE15BatchSummary) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(summary.title)
                .font(.title2.weight(.semibold))
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var columns: [GridItem] {
        [GridItem(.adaptive(minimum: 260), spacing: DemlemeMetric.space3, alignment: .top)]
    }

    private func metricTitle(_ metric: IPadE15Metric) -> String {
        UiText.text("batch.metric.\(metric.id)", fallback: metric.id)
    }

    private func valueText(_ metric: IPadE15Metric) -> String {
        guard let value = metric.actual ?? metric.planned else {
            return E15Text.noValue.value
        }
        return UiText.number(value)
    }

    /// Plan and difference are server values. The client only formats them.
    private func footnote(_ metric: IPadE15Metric) -> String? {
        var parts: [String] = []
        if metric.actual != nil, let planned = metric.planned {
            parts.append("\(E15Text.plan.value) \(UiText.quantity(planned, unitCode: metric.unitCode))")
        }
        if let difference = metric.difference {
            parts.append("\(E15Text.difference.value) \(UiText.quantity(difference, unitCode: metric.unitCode))")
        }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

#Preview("E15 Batch summary") {
    NavigationStack {
        IPadE15BatchSummaryView(service: E15PreviewService(), batchID: "preview")
    }
}

private struct E15PreviewService: IPadE15BatchSummaryService {
    func summary(batchID: String) async throws -> IPadE15BatchSummary {
        IPadE15BatchSummary(
            batchID: batchID,
            title: "Batch 24-07",
            metrics: [
                IPadE15Metric(id: "og_sg", planned: 1.055, actual: 1.057, difference: 0.002, unitCode: "sg"),
                IPadE15Metric(id: "volume_l", planned: 20, actual: 19.5, difference: -0.5, unitCode: "l")
            ],
            steps: IPadE15Steps(done: 1, total: 7)
        )
    }

    func saveActual(_ input: IPadE15ActualInput, batchID: String) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func transition(batchID: String, toStage _: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func deductStock(batchID _: String) async throws -> IPadE15Deduction {
        IPadE15Deduction(movements: [], skipped: [], warnings: [])
    }

    func saveTastingNote(_: String, batchID: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func stockModuleOn() async throws -> Bool { true }
}
