import SwiftUI

/// E63 (`pane-yd`) on the iPhone: the live support stores behind the compact `PhoneSupportView`.
///
/// The requests, the reply area, the new request form and the access sheet are the shared
/// support feature. The search field filters the loaded requests; the server has no search here.
struct PhoneSupportDestination: View {
    @State private var store: SupportStore
    @State private var accessStore: SupportAccessStore
    @State private var coordinator = PhoneActionCoordinator()
    @State private var search = ""
    @State private var showingDetail = false
    @State private var showingComposer = false
    @State private var showingAccess = false

    private let screenText = SupportScreenText.app()

    init(service: any SupportService, access: any SupportAccessService) {
        _store = State(initialValue: SupportStore(service: service))
        _accessStore = State(initialValue: SupportAccessStore(service: access))
    }

    var body: some View {
        content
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
            .navigationDestination(isPresented: $showingDetail) {
                if let detail = store.detail {
                    SupportRequestDetailView(store: store, detail: detail, text: screenText)
                        .id(detail.request.id)
                }
            }
            .sheet(isPresented: $showingComposer) {
                NewSupportRequestView(store: store, text: screenText)
            }
            .sheet(isPresented: $showingAccess) {
                SupportAccessView(store: accessStore, request: store.detail?.request)
            }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(screenText.loading)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("phone.support.loading")
        case let .failed(failure):
            failureView(failure)
        case .empty, .ready:
            list
        }
    }

    private var list: some View {
        PhoneSupportView(
            search: $search,
            text: Self.listText(screenText),
            requests: store.requests(matching: search).map { Self.row($0, text: screenText) },
            coordinator: coordinator,
            openArticle: { _ in },
            openRequest: { try await open($0) },
            createRequest: { showingComposer = true },
            errorText: { error in
                let failure = (error as? PhoneSupportOpenError)?.failure ?? SupportFailure(error: error)
                return screenText.failure(failure).message
            }
        )
    }

    private func failureView(_ failure: SupportFailure) -> some View {
        let value = screenText.failure(failure)
        return Callout(
            tone: .error,
            title: value.title,
            message: value.message,
            action: CalloutAction(title: screenText.retryButton) {
                Task { await store.load() }
            }
        )
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .accessibilityIdentifier("phone.support.load_error")
    }

    private func open(_ id: String) async throws {
        guard let requestID = UUID(uuidString: id) else { return }
        await store.select(requestID)
        guard store.detail?.request.id == requestID else {
            throw PhoneSupportOpenError(failure: store.actionFailure ?? .unavailable(requestID: nil))
        }
        showingDetail = true
    }

    static func listText(_ text: SupportScreenText) -> PhoneSupportText {
        PhoneSupportText(
            title: text.title,
            searchPlaceholder: text.searchPlaceholder,
            requestsTitle: text.requestsTitle,
            createTitle: text.newRequestButton,
            emptyMessage: text.emptyMessage,
            errorTitle: text.failure(.unavailable(requestID: nil)).title
        )
    }

    static func row(_ request: SupportRequest, text: SupportScreenText) -> PhoneSupportRequest {
        PhoneSupportRequest(
            id: request.id.uuidString,
            title: request.title,
            subtitle: "#\(request.publicNumber) · \(text.status(request.status)) · \(text.topic(request.topic))",
            systemImage: SupportRequestRow.symbol(for: request.status)
        )
    }
}

/// A request that could not be opened.
private struct PhoneSupportOpenError: Error {
    let failure: SupportFailure
}
