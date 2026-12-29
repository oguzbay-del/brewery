import SwiftUI

struct SupportScreenText: Sendable {
    let title: String
    let searchPlaceholder: String
    let helpTitle: String
    let allArticles: String
    let noArticles: String
    let articleFooter: String
    let requestsTitle: String
    let newRequestTitle: String
    let newRequestButton: String
    let kindLabel: String
    let topicLabel: String
    let titleLabel: String
    let titlePlaceholder: String
    let messageLabel: String
    let messagePlaceholder: String
    let sendButton: String
    let cancelButton: String
    let retryButton: String
    let replyPlaceholder: String
    let replyButton: String
    let resolveButton: String
    let emptyTitle: String
    let emptyMessage: String
    let noRequestMatch: String
    let noSelection: String
    let loading: String
    let loadingRequest: String
    let retracted: String
    let edited: String
    let resolvedNote: String
    let closedNote: String
    let customerAuthor: String
    let supportAuthor: String
    let kind: @Sendable (String) -> String
    let topic: @Sendable (String) -> String
    let status: @Sendable (String) -> String
    let failure: @Sendable (SupportFailure) -> SupportFailureText
}

struct SupportFailureText: Sendable, Equatable {
    let title: String
    let message: String
}

/// A row of the E63 sidebar.
enum SupportSelection: Hashable {
    case article(String)
    case request(UUID)
}

/// E63 pane-yd on the iPad. The sidebar holds the help articles and the request list; the detail
/// pane shows the selected article or request. The help articles come with the app, so they show
/// also when the requests cannot load. A fixed sidebar column width keeps both panes usable on
/// an 11 inch and a 13 inch iPad in portrait and landscape.
struct SupportView: View {
    let store: SupportStore
    let text: SupportScreenText
    /// Support access grants and history. `nil` hides the button (previews).
    var access: SupportAccessStore?
    var articles: [HelpArticle] = HelpSearch.articles()

    @State private var searchText = ""
    @State private var showsAllArticles = false
    @State private var articleID: String?
    @State private var showingComposer = false
    @State private var showingAccess = false

    var body: some View {
        NavigationSplitView {
            sidebar
                .navigationSplitViewColumnWidth(min: 280, ideal: 320, max: 360)
                .navigationTitle(text.title)
                .toolbar { sidebarToolbar }
        } detail: {
            detailPane
        }
        .searchable(text: $searchText, placement: .sidebar, prompt: text.searchPlaceholder)
        .task { await store.load() }
        .task { await access?.load() }
        .sheet(isPresented: $showingComposer) {
            // The new request opens in the detail pane.
            NewSupportRequestView(store: store, text: text, access: access) { articleID = nil }
        }
        .sheet(isPresented: $showingAccess) {
            if let access {
                SupportAccessView(store: access, request: store.detail?.request)
            }
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
        // `.contain` keeps the identifiers of the buttons and rows inside.
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("screen.e63")
    }

    @ToolbarContentBuilder
    private var sidebarToolbar: some ToolbarContent {
        ToolbarItem(placement: .primaryAction) {
            Button {
                showingComposer = true
            } label: {
                Label(text.newRequestButton, systemImage: "plus")
            }
            .accessibilityIdentifier("support.create")
        }
        if access != nil {
            ToolbarItem(placement: .secondaryAction) {
                Button {
                    showingAccess = true
                } label: {
                    Label(SupportAccessText.text(.title), systemImage: "lock.open")
                }
                .accessibilityIdentifier("support.access")
            }
        }
    }

    private var sidebar: some View {
        List(selection: selection) {
            Section(text.helpTitle) { articleRows }
            Section(text.requestsTitle) { requestRows }
        }
        .accessibilityIdentifier("support.request_list")
    }

    @ViewBuilder
    private var articleRows: some View {
        let found = HelpSearch.results(searchText, in: articles)
        let shown = HelpSearch.shortList(found, isSearching: !searchText.isEmpty, showsAll: showsAllArticles)
        if found.isEmpty {
            Text(text.noArticles)
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityIdentifier("support.help.empty")
        }
        ForEach(shown) { article in
            Text(article.title)
                .tag(SupportSelection.article(article.id))
                .accessibilityIdentifier("support.help.\(article.id)")
        }
        if shown.count < found.count {
            Button("\(text.allArticles) (\(found.count))") { showsAllArticles = true }
                .accessibilityIdentifier("support.help.all")
        }
    }

    @ViewBuilder
    private var requestRows: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(text.loading)
                .frame(maxWidth: .infinity)
                .accessibilityIdentifier("support.loading")
        case .empty:
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(text.emptyTitle)
                Text(text.emptyMessage)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("support.empty")
        case let .failed(failure):
            failureView(failure) { await store.load() }
                .accessibilityIdentifier("support.error")
        case .ready:
            let requests = store.requests(matching: searchText)
            if requests.isEmpty {
                Text(text.noRequestMatch)
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("support.search.empty")
            }
            ForEach(requests) { request in
                SupportRequestRow(request: request, text: text)
                    .tag(SupportSelection.request(request.id))
                    .accessibilityIdentifier("support.request.\(request.id.uuidString)")
            }
        }
    }

    @ViewBuilder
    private var detailPane: some View {
        if let article = articles.first(where: { $0.id == articleID }) {
            HelpArticleView(article: article, text: text) { showingComposer = true }
                .id(article.id)
        } else if let detail = store.detail {
            SupportRequestDetailView(store: store, detail: detail, text: text, access: access)
                .id(detail.request.id)
        } else if let failure = store.detailFailure {
            failureView(failure) { await store.select(store.selectedRequestID) }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .accessibilityIdentifier("support.detail.error")
        } else if store.selectedRequestID != nil {
            ProgressView(text.loadingRequest)
                .accessibilityIdentifier("support.detail.loading")
        } else {
            ContentUnavailableView(
                text.noSelection,
                systemImage: "questionmark.bubble"
            )
            .accessibilityIdentifier("support.detail.empty")
        }
    }

    private var selection: Binding<SupportSelection?> {
        Binding(
            get: { articleID.map(SupportSelection.article) ?? store.selectedRequestID.map(SupportSelection.request) },
            set: { value in
                switch value {
                case let .article(id):
                    articleID = id
                case let .request(id):
                    articleID = nil
                    Task { await store.select(id) }
                case nil:
                    articleID = nil
                    Task { await store.select(nil) }
                }
            }
        )
    }

    private func failureView(
        _ failure: SupportFailure,
        retry: @escaping @MainActor () async -> Void
    ) -> some View {
        let value = text.failure(failure)
        return Callout(
            tone: .error,
            title: value.title,
            message: value.message,
            action: CalloutAction(title: text.retryButton) { Task { await retry() } }
        )
    }
}

struct SupportRequestRow: View {
    let request: SupportRequest
    let text: SupportScreenText

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text("#\(request.publicNumber)")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(DemlemeColor.tint)
                Spacer(minLength: 0)
                StatusBadge(
                    tone: Self.tone(for: request.status),
                    label: text.status(request.status),
                    systemImage: Self.symbol(for: request.status)
                )
            }
            Text(request.title)
                .font(.body.weight(.medium))
                .foregroundStyle(DemlemeColor.label)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
            Text(text.subject(kind: request.kind, topic: request.topic))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
        .padding(.vertical, DemlemeMetric.space1)
        .accessibilityElement(children: .combine)
    }

    static func tone(for status: String) -> GristoraTone {
        switch status {
        case "answered": .info
        case "resolved": .ok
        case "closed": .neutral
        default: .warning
        }
    }

    static func symbol(for status: String) -> String {
        switch status {
        case "answered": "bubble.left.and.text.bubble.right.fill"
        case "resolved": "checkmark.circle.fill"
        case "closed": "lock.fill"
        default: "circle.fill"
        }
    }
}
