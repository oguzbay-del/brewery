import SwiftUI

struct PhoneSupportRequest: Identifiable, Sendable {
    let id: String
    let title: String
    let subtitle: String
    let systemImage: String
}

struct PhoneSupportText: Sendable {
    let title: String
    let searchPlaceholder: String
    let helpTitle: String
    let allArticles: String
    let noArticles: String
    let requestsTitle: String
    let createTitle: String
    let emptyMessage: String
    let loading: String
    let retryTitle: String
    let errorTitle: String
}

/// The state of the request list. The help articles show in every state.
enum PhoneSupportRequestList: Sendable {
    case loading
    case failed(title: String, message: String)
    case ready([PhoneSupportRequest])
}

/// Compact E63 adapter. Help articles, search and request records come from the shared
/// support feature. Destructive support data access remains a server concern.
struct PhoneSupportView: View {
    @Binding var search: String
    let text: PhoneSupportText
    let articles: [HelpArticle]
    let requests: PhoneSupportRequestList
    let coordinator: PhoneActionCoordinator
    let openArticle: (HelpArticle) -> Void
    let openRequest: (String) async throws -> Void
    let createRequest: () async throws -> Void
    let retry: @MainActor () async -> Void
    let errorText: (any Error) -> String

    @State private var showsAllArticles = false

    var body: some View {
        List {
            Section {
                TextField(text.searchPlaceholder, text: $search)
                    .textInputAutocapitalization(.never)
                    .submitLabel(.search)
                    .accessibilityIdentifier("phone.support.search")
            }

            Section(text.helpTitle) {
                let shown = HelpSearch.shortList(articles, isSearching: !search.isEmpty, showsAll: showsAllArticles)
                if articles.isEmpty {
                    Text(text.noArticles)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("phone.support.help.empty")
                }
                ForEach(shown) { article in
                    Button {
                        openArticle(article)
                    } label: {
                        HStack(spacing: DemlemeMetric.space3) {
                            Text(article.title)
                                .foregroundStyle(DemlemeColor.label)
                            Spacer()
                            chevron
                        }
                    }
                    .accessibilityIdentifier("phone.support.help.\(article.id)")
                }
                if shown.count < articles.count {
                    Button("\(text.allArticles) (\(articles.count))") { showsAllArticles = true }
                        .accessibilityIdentifier("phone.support.help.all")
                }
            }

            Section {
                Button {
                    run(id: "create") {
                        try await createRequest()
                    }
                } label: {
                    Label(text.createTitle, systemImage: "plus.message")
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(coordinator.pendingActionID != nil)
                .accessibilityIdentifier("phone.support.create")
            }

            Section(text.requestsTitle) { requestRows }

            if let error = coordinator.errorMessage {
                Section {
                    Callout(tone: .error, title: text.errorTitle, message: error)
                        .accessibilityIdentifier("phone.support.error")
                }
            }
        }
        .navigationTitle(text.title)
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("screen.e63")
    }

    @ViewBuilder
    private var requestRows: some View {
        switch requests {
        case .loading:
            ProgressView(text.loading)
                .frame(maxWidth: .infinity)
                .accessibilityIdentifier("phone.support.loading")
        case let .failed(title, message):
            Callout(
                tone: .error,
                title: title,
                message: message,
                action: CalloutAction(title: text.retryTitle) { Task { await retry() } }
            )
            .accessibilityIdentifier("phone.support.load_error")
        case let .ready(requests):
            if requests.isEmpty {
                PhoneStateView(
                    content: PhoneStateContent(kind: .empty, title: text.emptyMessage),
                    action: nil
                )
            } else {
                ForEach(requests) { requestRow($0) }
            }
        }
    }

    private func requestRow(_ request: PhoneSupportRequest) -> some View {
        Button {
            run(id: "request:\(request.id)") {
                try await openRequest(request.id)
            }
        } label: {
            HStack(spacing: DemlemeMetric.space3) {
                Image(systemName: request.systemImage)
                    .foregroundStyle(DemlemeColor.tint)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(request.title)
                    Text(request.subtitle)
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label2)
                }
                Spacer()
                if coordinator.pendingActionID == "request:\(request.id)" {
                    ProgressView(UiText.text("daily.loading")).controlSize(.small)
                } else {
                    chevron
                }
            }
            .accessibilityIdentifier("phone.support.request.\(request.id)")
        }
    }

    private var chevron: some View {
        Image(systemName: "chevron.forward")
            .font(.footnote.weight(.semibold))
            .foregroundStyle(DemlemeColor.label3)
            .accessibilityHidden(true)
    }

    private func run(id: String, operation: @escaping () async throws -> Void) {
        Task {
            await coordinator.run(id: id, errorText: errorText, operation: operation)
        }
    }
}
