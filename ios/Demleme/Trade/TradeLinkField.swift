import Observation
import SwiftUI

/// State of the search in a link list. It shows the first page; a narrower search finds the rest.
@MainActor
@Observable
final class TradeLinkSearch {
    typealias Loader = @MainActor (String?) async throws -> TradePage<TradeLinkOption>

    private let loader: Loader
    private(set) var options: [TradeLinkOption] = []
    private(set) var hasMore = false
    private(set) var failure: PurchasingFailure?
    private(set) var isLoading = true
    var search = ""

    /// Only the answer of the newest read reaches the state.
    private var generation = 0

    init(loader: @escaping Loader) {
        self.loader = loader
    }

    func load() async {
        generation += 1
        let current = generation
        isLoading = true
        failure = nil
        let needle = search.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            let page = try await loader(needle.isEmpty ? nil : needle)
            guard current == generation else { return }
            options = page.items
            hasMore = page.nextCursor != nil
        } catch {
            guard current == generation, !Task.isCancelled else { return }
            options = []
            hasMore = false
            failure = PurchasingFailure(error)
        }
        isLoading = false
    }
}

/// A form row that links the card to an ingredient or a recipe. An empty selection is no link.
struct TradeLinkField: View {
    let title: String
    let kind: TradeLinkKind
    let service: any TradeCardsService
    @Binding var selection: String
    @State private var chosen: TradeLinkOption?

    init(title: String, kind: TradeLinkKind, service: any TradeCardsService, selection: Binding<String>) {
        self.title = title
        self.kind = kind
        self.service = service
        _selection = selection
    }

    var body: some View {
        NavigationLink {
            TradeLinkList(title: title, kind: kind, service: service, selection: selection) { option in
                chosen = option
                selection = option?.id ?? ""
            }
        } label: {
            LabeledContent(title, value: value)
        }
        .accessibilityIdentifier("trade.link.\(kind)")
        .task(id: selection) {
            guard !selection.isEmpty, chosen?.id != selection else { return }
            // Without the name, the row still shows that there is a link.
            chosen = try? await service.linkOption(kind, id: selection)
        }
    }

    private var value: String {
        if selection.isEmpty { return TradeText.noLink }
        guard let chosen, chosen.id == selection else { return TradeText.linked }
        return chosen.name
    }
}

private struct TradeLinkList: View {
    let title: String
    let selection: String
    let choose: (TradeLinkOption?) -> Void
    @State private var store: TradeLinkSearch
    @Environment(\.dismiss) private var dismiss

    @MainActor
    init(
        title: String,
        kind: TradeLinkKind,
        service: any TradeCardsService,
        selection: String,
        choose: @escaping (TradeLinkOption?) -> Void
    ) {
        self.title = title
        self.selection = selection
        self.choose = choose
        _store = State(initialValue: TradeLinkSearch { try await service.linkOptions(kind, search: $0) })
    }

    var body: some View {
        List {
            row(nil)
            if let failure = store.failure {
                Callout(tone: .error, title: failure.message)
            } else if store.isLoading {
                ProgressView(TradeText.loading)
            } else if store.options.isEmpty {
                Text(TradeText.empty)
            }
            ForEach(store.options) { option in
                row(option)
            }
            if store.hasMore {
                Text(TradeText.narrowSearch)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .navigationTitle(title)
        .searchable(text: $store.search, prompt: TradeText.search)
        .task(id: store.search) {
            // A new key cancels the task, so fast typing sends one request.
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled else { return }
            await store.load()
        }
    }

    private func row(_ option: TradeLinkOption?) -> some View {
        Button {
            choose(option)
            dismiss()
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(option?.name ?? TradeText.noLink)
                        .foregroundStyle(DemlemeColor.label)
                    if let manufacturer = option?.manufacturer {
                        Text(manufacturer)
                            .font(.subheadline)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                }
                Spacer()
                if (option?.id ?? "") == selection {
                    Image(systemName: "checkmark")
                }
            }
        }
    }
}
