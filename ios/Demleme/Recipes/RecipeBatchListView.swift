import SwiftUI

struct RecipeBatchFilterOption: Identifiable {
    let id: String
    let label: String
}

struct RecipeBatchListLabels {
    let search: String
    let favorites: String
    let folder: String
    let tag: String
    let kind: String
    let stage: String
    let loading: String
    let empty: String
    let error: String
    let retry: String
    let more: String
    let selectItem: String
    let unknownStage: String
    let stageNames: [String: String]
}

struct RecipeBatchListView: View {
    let store: RecipeBatchListStore
    let labels: RecipeBatchListLabels
    var folders: [RecipeBatchFilterOption] = []
    var tags: [RecipeBatchFilterOption] = []
    var kinds: [RecipeBatchFilterOption] = []
    var stages: [RecipeBatchFilterOption] = []
    var onSelect: (RecipeBatchListRow) -> Void

    @State private var request = RecipeBatchListRequest()
    @State private var pageRequest = 0
    @State private var reloadRequest = 0

    private var search: Binding<String> {
        Binding {
            request.kind == .recipes ? request.recipes.query : request.batches.query
        } set: { value in
            if request.kind == .recipes {
                request.recipes.query = value
            } else {
                request.batches.query = value
            }
        }
    }

    private var title: String {
        request.kind == .recipes ? UiText.text("nav.recipes") : UiText.text("nav.batches")
    }

    var body: some View {
        NavigationSplitView {
            List {
                Button(UiText.text("nav.recipes")) { request.kind = .recipes }
                Button(UiText.text("nav.batches")) { request.kind = .batches }
            }
            .navigationTitle(title)
        } content: {
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                filters
                list
            }
            .searchable(text: search, prompt: Text(labels.search))
            .navigationTitle(title)
        } detail: {
            ContentUnavailableView(labels.selectItem, systemImage: "book.closed")
        }
        .task(id: LoadRequest(request: request, count: reloadRequest)) { await store.load(request) }
        .task(id: pageRequest) {
            if pageRequest > 0 { await store.loadNext(for: request) }
        }
        .onChange(of: request) { _, _ in pageRequest = 0 }
    }

    @ViewBuilder
    private var filters: some View {
        if request.kind == .recipes {
            Toggle(labels.favorites, isOn: $request.recipes.favorite)
                .padding(.horizontal, DemlemeMetric.space4)
            if !folders.isEmpty {
                filterPicker(labels.folder, options: folders, selection: $request.recipes.folderID)
            }
            if !tags.isEmpty {
                filterPicker(labels.tag, options: tags, selection: $request.recipes.tagID)
            }
            if !kinds.isEmpty {
                filterPicker(labels.kind, options: kinds, selection: $request.recipes.kind)
            }
        } else if !stages.isEmpty {
            filterPicker(labels.stage, options: stages, selection: $request.batches.stage)
        }
    }

    private func filterPicker(
        _ title: String, options: [RecipeBatchFilterOption], selection: Binding<String?>
    ) -> some View {
        Picker(title, selection: selection) {
            Text(UiText.text("containers.filter_all")).tag(Optional<String>.none)
            ForEach(options) { option in
                Text(option.label).tag(Optional(option.id))
            }
        }
        .padding(.horizontal, DemlemeMetric.space4)
    }

    @ViewBuilder
    private var list: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(labels.loading).frame(maxWidth: .infinity, maxHeight: .infinity)
        case .empty:
            ContentUnavailableView(labels.empty, systemImage: "tray")
        case .failed:
            Callout(
                tone: .error, title: labels.error,
                action: CalloutAction(title: labels.retry) { reloadRequest += 1 }
            )
            .padding(DemlemeMetric.space4)
        case .ready:
            List {
                ForEach(store.rows) { row in
                    Button { onSelect(row) } label: { rowLabel(row) }
                }
                if store.nextCursor != nil {
                    if store.loadingMore {
                        ProgressView(labels.loading)
                    } else if store.pageFailed {
                        Callout(
                            tone: .error, title: labels.error,
                            action: CalloutAction(title: labels.retry) { pageRequest += 1 }
                        )
                    } else {
                        Button(labels.more) { pageRequest += 1 }
                            .buttonStyle(.gristoraSecondary)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func rowLabel(_ row: RecipeBatchListRow) -> some View {
        switch row {
        case .recipe(let item):
            Text(item.name)
        case .batch(let item):
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(item.name)
                Text("\(item.code) · \(labels.stageNames[item.stage] ?? labels.unknownStage)")
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
    }

    private struct LoadRequest: Equatable {
        let request: RecipeBatchListRequest
        let count: Int
    }
}
