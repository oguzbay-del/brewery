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
    case tastingNote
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
        case .tastingNote: "ipad.e15.tasting_note"
        case .noValue: "ipad.e15.no_value"
        }
    }

    var fallback: String {
        switch self {
        case .title: "Batch summary"
        case .loading: "Loading the batch summary"
        case .emptyTitle: "No summary for this batch"
        case .emptyMessage: "The server sent no plan value and no actual value for this batch."
        case .permissionTitle: "This batch is not open"
        case .permissionMessage: "Sign in with a workspace account and try again."
        case .errorTitle: "The summary did not load"
        case .unavailableMessage: "The server is not available. Try again."
        case .requestMessage: "The request failed. Try again."
        case .retry: "Try again"
        case .plan: "Plan"
        case .tastingNote: "Tasting note"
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

    init(service: any IPadE15BatchSummaryService, batchID: String) {
        _store = State(initialValue: IPadE15BatchSummaryStore(service: service, batchID: batchID))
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
                if !summary.lines.isEmpty {
                    LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                        ForEach(summary.lines) { line in
                            SummaryCard(
                                title: lineTitle(line),
                                value: valueText(line),
                                unit: unitText(line),
                                footnote: footnote(line)
                            )
                            .accessibilityIdentifier("e15.line.\(line.id)")
                        }
                    }
                }
                if let note = summary.tastingNote {
                    tastingNoteView(note)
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
            if let status = summary.status {
                Text(statusText(status))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func tastingNoteView(_ note: String) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(E15Text.tastingNote.value)
                .font(.headline)
                .foregroundStyle(DemlemeColor.tint)
                .fixedSize(horizontal: false, vertical: true)
            Text(note)
                .font(.body)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
        )
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("e15.tasting-note")
    }

    private var columns: [GridItem] {
        [GridItem(.adaptive(minimum: 260), spacing: DemlemeMetric.space3, alignment: .top)]
    }

    private func lineTitle(_ line: IPadE15Line) -> String {
        let fallback = line.label ?? line.kind
        guard !line.kind.isEmpty else { return fallback }
        return UiText.text("batch.line.\(line.kind)", fallback: fallback)
    }

    private func valueText(_ line: IPadE15Line) -> String {
        guard let value = line.actual ?? line.planned else {
            return E15Text.noValue.value
        }
        return UiText.number(value)
    }

    private func unitText(_ line: IPadE15Line) -> String {
        guard let code = line.unitCode else { return "" }
        return UiText.unitSymbol(code)
    }

    private func footnote(_ line: IPadE15Line) -> String? {
        guard line.actual != nil, let planned = line.planned else { return nil }
        let formatted = line.unitCode.map { UiText.quantity(planned, unitCode: $0) }
            ?? UiText.number(planned)
        return "\(E15Text.plan.value) \(formatted)"
    }

    private func statusText(_ status: String) -> String {
        UiText.text("batch.status.\(status)", fallback: status)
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
            status: "fermenting",
            lines: [
                IPadE15Line(id: "og", kind: "og", label: nil, planned: 1.052, actual: 1.050, unitCode: "sg"),
                IPadE15Line(id: "volume", kind: "volume", label: nil, planned: 20, actual: 19.5, unitCode: "l")
            ],
            tastingNote: "Clean bitterness. Citrus in the aroma."
        )
    }

    func saveActual(_ input: IPadE15ActualInput, batchID: String) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }
}
