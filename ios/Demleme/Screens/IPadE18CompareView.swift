import SwiftUI

@MainActor
struct IPadE18CompareView: View {
    @State private var store: IPadE18CompareStore
    private let fromVersionID: String
    private let toVersionID: String

    init(
        service: any IPadE18CompareService,
        fromVersionID: String,
        toVersionID: String
    ) {
        _store = State(initialValue: IPadE18CompareStore(service: service))
        self.fromVersionID = fromVersionID
        self.toVersionID = toVersionID
    }

    var body: some View {
        Group {
            switch store.phase {
            case .idle, .loading:
                loadingState
            case .empty:
                emptyState
            case let .loaded(snapshot):
                loadedList(snapshot)
            case .failed:
                errorState
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DemlemeColor.bg)
        .task {
            if case .idle = store.phase {
                await store.load(fromVersionID: fromVersionID, toVersionID: toVersionID)
            }
        }
    }

    private var loadingState: some View {
        StateView(kind: .loading, title: UiText.text("compare.loading"))
    }

    private var emptyState: some View {
        StateView(
            kind: .empty,
            title: UiText.text("compare.empty.title"),
            message: UiText.text("compare.empty.message"),
            actionTitle: UiText.text("compare.retry"),
            action: retry
        )
    }

    private var errorState: some View {
        StateView(
            kind: .error,
            title: UiText.text("compare.error.title"),
            message: UiText.text("compare.error.message"),
            actionTitle: UiText.text("compare.retry"),
            action: retry
        )
    }

    private func loadedList(_ snapshot: IPadCompareSnapshot) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                ForEach(snapshot.fields) { field in
                    fieldRow(field, snapshot: snapshot)
                }
            }
            .padding(DemlemeMetric.space4)
        }
    }

    private func fieldRow(
        _ field: IPadCompareField,
        snapshot: IPadCompareSnapshot
    ) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(field.label)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            HStack(alignment: .top, spacing: DemlemeMetric.space3) {
                SummaryCard(
                    title: snapshot.fromVersion,
                    value: field.fromValue ?? emptyValue,
                    unit: ""
                )
                SummaryCard(
                    title: snapshot.toVersion,
                    value: field.toValue ?? emptyValue,
                    unit: ""
                )
            }
        }
    }

    private var emptyValue: String {
        "—"
    }

    private func retry() {
        Task { await store.reload() }
    }
}
