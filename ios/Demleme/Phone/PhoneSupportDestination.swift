import SwiftUI

/// E63 (`pane-yd`) on the iPhone: the live support stores behind the compact `PhoneSupportView`.
///
/// The requests, the reply area, the new request form and the access sheet are the shared
/// support feature. The search field filters the help articles, which come with the app, and the
/// loaded requests. The server has no search here.
struct PhoneSupportDestination: View {
    /// The screen on top of the list.
    private enum Destination: Hashable {
        case article(HelpArticle)
        /// The request that the store has loaded.
        case request
    }

    @State private var store: SupportStore
    @State private var accessStore: SupportAccessStore
    @State private var coordinator = PhoneActionCoordinator()
    @State private var search = ""
    @State private var destination: Destination?
    @State private var showingComposer = false
    @State private var showingAccess = false

    private let screenText = SupportScreenText.app()

    init(service: any SupportService, access: any SupportAccessService) {
        _store = State(initialValue: SupportStore(service: service))
        _accessStore = State(initialValue: SupportAccessStore(service: access))
    }

    var body: some View {
        list
            .navigationTitle(screenText.title)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showingAccess = true
                    } label: {
                        Label(SupportAccessText.text(.title), systemImage: "lock.open")
                    }
                    .accessibilityIdentifier("phone.support.access")
                }
            }
            .task {
                if store.phase == .idle { await store.load() }
            }
            .task { await accessStore.load() }
            .navigationDestination(item: $destination) { screen(for: $0) }
            .sheet(isPresented: $showingComposer) {
                NewSupportRequestView(store: store, text: screenText, access: accessStore) {
                    // The request shows if the access was given.
                    destination = .request
                }
            }
            .sheet(isPresented: $showingAccess) {
                SupportAccessView(store: accessStore, request: store.detail?.request)
            }
    }

    @ViewBuilder
    private func screen(for destination: Destination) -> some View {
        switch destination {
        case let .article(article):
            HelpArticleView(article: article, text: screenText) { showingComposer = true }
        case .request:
            if let detail = store.detail {
                SupportRequestDetailView(store: store, detail: detail, text: screenText, access: accessStore)
                    .id(detail.request.id)
            }
        }
    }

    private var requestList: PhoneSupportRequestList {
        switch store.phase {
        case .idle, .loading:
            return .loading
        case let .failed(failure):
            let value = screenText.failure(failure)
            return .failed(title: value.title, message: value.message)
        case .empty, .ready:
            return .ready(store.requests(matching: search).map { Self.row($0, text: screenText) })
        }
    }

    private var list: some View {
        PhoneSupportView(
            search: $search,
            text: Self.listText(screenText, isSearching: !search.isEmpty),
            articles: HelpSearch.results(search, in: HelpSearch.articles()),
            requests: requestList,
            coordinator: coordinator,
            openArticle: { destination = .article($0) },
            openRequest: { try await open($0) },
            createRequest: { showingComposer = true },
            retry: { await store.load() },
            errorText: { error in
                let failure = (error as? PhoneSupportOpenError)?.failure ?? SupportFailure(error: error)
                return screenText.failure(failure).message
            }
        )
    }

    private func open(_ id: String) async throws {
        guard let requestID = UUID(uuidString: id) else { return }
        await store.select(requestID)
        guard store.detail?.request.id == requestID else {
            throw PhoneSupportOpenError(failure: store.detailFailure ?? .unavailable(requestID: nil))
        }
        destination = .request
    }

    static func listText(_ text: SupportScreenText, isSearching: Bool = false) -> PhoneSupportText {
        PhoneSupportText(
            title: text.title,
            searchPlaceholder: text.searchPlaceholder,
            helpTitle: text.helpTitle,
            allArticles: text.allArticles,
            noArticles: text.noArticles,
            requestsTitle: text.requestsTitle,
            createTitle: text.newRequestButton,
            emptyMessage: isSearching ? text.noRequestMatch : text.emptyMessage,
            loading: text.loading,
            retryTitle: text.retryButton,
            errorTitle: text.failure(.unavailable(requestID: nil)).title
        )
    }

    static func row(_ request: SupportRequest, text: SupportScreenText) -> PhoneSupportRequest {
        let subject = text.subject(kind: request.kind, topic: request.topic)
        return PhoneSupportRequest(
            id: request.id.uuidString,
            title: request.title,
            subtitle: "#\(request.publicNumber) · \(text.status(request.status)) · \(subject)",
            systemImage: SupportRequestRow.symbol(for: request.status)
        )
    }
}

/// A request that could not be opened.
private struct PhoneSupportOpenError: Error {
    let failure: SupportFailure
}
