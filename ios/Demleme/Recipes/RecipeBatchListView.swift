import SwiftUI

/// Label and touch-target rules for the iOS uplift (#2187).
enum UpliftLabels {
    static let minTap: CGFloat = 44
    static let batchScanUsesButtonStyle = true
    static let codeFieldShowsVisibleLabel = true
    static let toolbarShowsTitleAndIcon = true

    static func filterCaption(title: String, value: String) -> String {
        "\(title): \(value)"
    }

    static func filterVoiceOver(title: String, value: String) -> String {
        "\(title), \(value)"
    }

    static func receiveName(ingredient: String, locale: KatalogLocale = .device) -> String {
        locale == .tr ? "\(ingredient) için teslim al" : "Receive for \(ingredient)"
    }

    static func receiveHint(locale: KatalogLocale = .device) -> String {
        locale == .tr
            ? "Bu malzeme için mal kabul formunu açar."
            : "Opens the receive form for this ingredient."
    }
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
    /// The minimum touch size for each filter control (Apple HIG).
    private static let controlMinHeight: CGFloat = 44

    let store: RecipeBatchListStore
    let labels: RecipeBatchListLabels
    var kinds: [RecipeBatchFilterOption] = []
    var stages: [RecipeBatchFilterOption] = []
    var onSelect: (RecipeBatchListRow) -> Void
    /// The detail screen for a selected row, or `nil` when the row has no detail here.
    var detail: ((RecipeBatchListRow) -> AnyView?)?
    /// An optional toolbar action of the recipe list (E01 "start from template", T3.11).
    private(set) var recipeAction: AnyView?
    /// The host changes this value to load the list again, for example after a template copy.
    private(set) var refreshCount = 0

    @State private var request: RecipeBatchListRequest
    @State private var pageRequest = 0
    @State private var reloadRequest = 0
    @State private var selected: RecipeBatchListRow?
    @State private var columnVisibility = NavigationSplitViewVisibility.automatic
    /// The column on top when the split view collapses (iPhone). A row tap moves to the detail.
    @State private var compactColumn = NavigationSplitViewColumn.content

    /// `initialKind` selects the list that opens first: the Recipes tab opens recipes, the
    /// Batches tab opens batches. The user can still switch in the sidebar.
    init(
        store: RecipeBatchListStore,
        labels: RecipeBatchListLabels,
        kinds: [RecipeBatchFilterOption] = [],
        stages: [RecipeBatchFilterOption] = [],
        initialKind: RecipeBatchListKind = .recipes,
        onSelect: @escaping (RecipeBatchListRow) -> Void,
        detail: ((RecipeBatchListRow) -> AnyView?)? = nil
    ) {
        self.store = store
        self.labels = labels
        self.kinds = kinds
        self.stages = stages
        self.onSelect = onSelect
        self.detail = detail
        _request = State(initialValue: RecipeBatchListRequest(kind: initialKind))
    }

    /// `initialKind` selects the list that opens first: the Recipes tab opens recipes, the
    /// Batches tab opens batches. The user can still switch in the sidebar.
    init(
        store: RecipeBatchListStore,
        labels: RecipeBatchListLabels,
        kinds: [RecipeBatchFilterOption] = [],
        stages: [RecipeBatchFilterOption] = [],
        initialKind: RecipeBatchListKind = .recipes,
        onSelect: @escaping (RecipeBatchListRow) -> Void
    ) {
        self.store = store
        self.labels = labels
        self.kinds = kinds
        self.stages = stages
        self.onSelect = onSelect
        _request = State(initialValue: RecipeBatchListRequest(kind: initialKind))
    }

    /// Adds a toolbar action to the recipe list. A new `refreshCount` loads the list again.
    func recipeListAction(_ action: AnyView?, refreshCount: Int) -> RecipeBatchListView {
        var copy = self
        copy.recipeAction = action
        copy.refreshCount = refreshCount
        return copy
    }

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
        NavigationSplitView(columnVisibility: $columnVisibility, preferredCompactColumn: $compactColumn) {
            List {
                Button {
                    request.kind = .recipes
                    compactColumn = .content
                } label: {
                    Label(UiText.text("nav.recipes"), systemImage: "book")
                }
                .accessibilityAddTraits(request.kind == .recipes ? .isSelected : [])
                .accessibilityIdentifier("recipe_batch_list.recipes")
                Button {
                    request.kind = .batches
                    compactColumn = .content
                } label: {
                    Label(UiText.text("nav.batches"), systemImage: "list.bullet")
                }
                .accessibilityAddTraits(request.kind == .batches ? .isSelected : [])
                .accessibilityIdentifier("recipe_batch_list.batches")
            }
            .navigationTitle(title)
        } content: {
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                filters
                list
            }
            .searchable(text: search, prompt: Text(labels.search))
            .navigationTitle(title)
            .toolbar {
                if request.kind == .recipes, let recipeAction {
                    ToolbarItem(placement: .primaryAction) { recipeAction }
                }
            }
            .task { await store.loadFilters() }
        } detail: {
            if let selected, let view = detail?(selected) {
                view.id(selected.id)
            } else {
                ContentUnavailableView(labels.selectItem, systemImage: "book.closed")
            }
        }
        .task(id: LoadRequest(request: request, count: reloadRequest + refreshCount)) { await store.load(request) }
        .task(id: pageRequest) {
            if pageRequest > 0 { await store.loadNext(for: request) }
        }
        .onChange(of: request) { _, _ in pageRequest = 0 }
        .onChange(of: request.kind) { _, _ in selected = nil }
    }

    @ViewBuilder
    private var filters: some View {
        if request.kind == .recipes {
            Toggle(labels.favorites, isOn: $request.recipes.favorite)
                .frame(minHeight: Self.controlMinHeight)
                .padding(.horizontal, DemlemeMetric.space4)
            if store.filtersFailed {
                Callout(
                    tone: .error, title: labels.error,
                    action: CalloutAction(title: labels.retry) { Task { await store.retryFilters() } }
                )
                .padding(.horizontal, DemlemeMetric.space4)
                .accessibilityIdentifier("recipe_batch_list.filters_retry")
            }
            if !store.folders.isEmpty {
                filterPicker(labels.folder, options: store.folders, selection: $request.recipes.folderID)
            }
            if !store.tags.isEmpty {
                filterPicker(labels.tag, options: store.tags, selection: $request.recipes.tagID)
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
        let value = selectedFilterLabel(selection.wrappedValue, options: options)
        return Menu {
            Button(UiText.text("containers.filter_all")) { selection.wrappedValue = nil }
            ForEach(options) { option in
                Button(option.label) { selection.wrappedValue = option.id }
            }
        } label: {
            HStack {
                Text(UpliftLabels.filterCaption(title: title, value: value))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label)
                    .multilineTextAlignment(.leading)
                Spacer(minLength: DemlemeMetric.space2)
                Image(systemName: "chevron.down")
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity, minHeight: UpliftLabels.minTap, alignment: .leading)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(title)
        .accessibilityValue(value)
        .accessibilityIdentifier("recipe_batch_list.filter.\(title)")
        .padding(.horizontal, DemlemeMetric.space4)
    }

    private func selectedFilterLabel(_ id: String?, options: [RecipeBatchFilterOption]) -> String {
        guard let id, let match = options.first(where: { $0.id == id }) else {
            return UiText.text("containers.filter_all")
        }
        return match.label
    }

    @ViewBuilder
    private var list: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(labels.loading)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("recipe_batch_list.loading")
        case .empty:
            ContentUnavailableView(labels.empty, systemImage: "tray")
                .accessibilityIdentifier("recipe_batch_list.empty")
        case .failed:
            Callout(
                tone: .error, title: labels.error,
                action: CalloutAction(title: labels.retry) { reloadRequest += 1 }
            )
            .padding(DemlemeMetric.space4)
            .accessibilityIdentifier("recipe_batch_list.error")
        case .ready:
            List {
                ForEach(store.rows) { row in
                    Button {
                        selected = row
                        onSelect(row)
                        if detail?(row) != nil { compactColumn = .detail }
                    } label: {
                        HStack(spacing: DemlemeMetric.space2) {
                            rowLabel(row)
                            Spacer(minLength: DemlemeMetric.space2)
                            Image(systemName: "chevron.right")
                                .foregroundStyle(DemlemeColor.label3)
                                .accessibilityHidden(true)
                        }
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("recipe_batch_list.row.\(row.id)")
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

    fileprivate struct LoadRequest: Equatable {
        let request: RecipeBatchListRequest
        let count: Int
    }
}

extension RecipeBatchListView {
    @ViewBuilder
    fileprivate func rowLabel(_ row: RecipeBatchListRow) -> some View {
        switch row {
        case .recipe(let item):
            Text(item.name)
                .lineLimit(2)
                .accessibilityLabel(item.name)
        case .batch(let item):
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(item.name)
                    .lineLimit(2)
                Text("\(item.code) · \(labels.stageNames[item.stage] ?? labels.unknownStage)")
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
        }
    }
}
