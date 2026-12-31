import SwiftUI

/// One card list with search, the active filter and pages. The row content comes from the caller.
struct TradeListView<Record: TradeRecord, Row: View>: View {
    @Bindable var store: TradeListStore<Record>
    @ViewBuilder let row: (Record) -> Row

    var body: some View {
        content
            .searchable(text: $store.search, prompt: TradeText.search)
            .safeAreaInset(edge: .top) {
                Toggle(TradeText.activeOnly, isOn: $store.activeOnly)
                    .padding(.horizontal, DemlemeMetric.space4)
                    .padding(.vertical, DemlemeMetric.space2)
                    .background(DemlemeColor.bg)
            }
            .task(id: ReadKey(search: store.search, activeOnly: store.activeOnly)) {
                // A new key cancels the task, so fast typing sends one request.
                try? await Task.sleep(for: .milliseconds(300))
                guard !Task.isCancelled else { return }
                await store.load()
            }
            .refreshable { await store.load() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            StateView(kind: .loading, title: TradeText.loading)
        case .empty:
            StateView(kind: .empty, title: TradeText.empty)
        case .failed(.permission):
            StateView(kind: .permission, title: PurchasingFailure.permission.message)
        case let .failed(failure):
            StateView(
                kind: .error,
                title: TradeText.loadError,
                message: failure.message,
                actionTitle: TradeText.retry
            ) {
                Task { await store.load() }
            }
        case .ready:
            List {
                if let notice = store.notice {
                    Callout(tone: .error, title: notice)
                }
                ForEach(store.records) { record in
                    row(record)
                }
                if store.nextCursor != nil {
                    Button(TradeText.more) {
                        Task { await store.loadMore() }
                    }
                    .disabled(store.isLoadingMore)
                }
            }
        }
    }

    private struct ReadKey: Equatable {
        let search: String
        let activeOnly: Bool
    }
}

/// Code and name of a card, with one detail line.
struct TradeRow<Record: TradeRecord>: View {
    let record: Record
    var detail: String?

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(record.name)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            Text([record.code, detail].compactMap(\.self).joined(separator: " · "))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
            if !record.active {
                Text(TradeText.inactive)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
