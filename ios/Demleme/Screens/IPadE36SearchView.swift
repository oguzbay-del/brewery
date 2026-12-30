import SwiftUI

enum IPadSearchText {
    static var title: String { IPadText.state("searchTitle") }
    static var placeholder: String { IPadText.state("searchPlaceholder") }
    static var hint: String { IPadText.state("searchHint") }
    static var noResults: String { IPadText.state("searchNoResults") }
    static var retry: String { IPadText.state("searchRetry") }
    static var clear: String { IPadText.state("searchClear") }
    static var failed: String { IPadText.state("searchFailed") }
    static var forbidden: String { IPadText.state("searchForbidden") }
    static var signIn: String { IPadText.state("searchSignInRequired") }
    static var noWorkspace: String { IPadText.state("searchNoWorkspace") }
}

struct IPadE36SearchView: View {
    @State private var store: IPadE36SearchStore
    @State private var text: String = ""
    /// The screen of a result. `nil` (previews and tests) makes no result a button.
    private let destination: ((SearchRecordTarget) -> AnyView)?

    init(service: any IPadE36SearchService, destination: ((SearchRecordTarget) -> AnyView)? = nil) {
        _store = State(initialValue: IPadE36SearchStore(service: service))
        self.destination = destination
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            searchField
            Divider()
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
        .navigationTitle(IPadSearchText.title)
        .navigationBarTitleDisplayMode(.inline)
    }

    private var searchField: some View {
        HStack(spacing: DemlemeMetric.space2) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityHidden(true)
            TextField(IPadSearchText.placeholder, text: $text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
                .onSubmit {
                    Task { await store.search(text) }
                }
            if !text.isEmpty {
                Button {
                    text = ""
                    store.clear()
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(DemlemeColor.label2)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(IPadSearchText.clear))
            }
        }
        .padding(.horizontal, DemlemeMetric.space4)
        .padding(.vertical, DemlemeMetric.space3)
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle:
            placeholder(IPadSearchText.hint)
        case .loading:
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .empty:
            placeholder(IPadSearchText.noResults)
        case .ready(let snapshot):
            resultsList(snapshot)
        case .permission(let failure):
            placeholder(permissionMessage(failure))
        case .failed:
            failedView
        }
    }

    private func resultsList(_ snapshot: IPadSearchSnapshot) -> some View {
        List(snapshot.records) { record in
            result(record)
        }
        .listStyle(.plain)
    }

    @ViewBuilder
    private func result(_ record: IPadSearchRecord) -> some View {
        if let destination, let target = SearchRecordTarget(kind: record.kind, id: record.id) {
            NavigationLink {
                destination(target)
            } label: {
                resultText(record)
            }
            .accessibilityIdentifier("screen.e36.result.\(record.id)")
        } else {
            resultText(record)
        }
    }

    private func resultText(_ record: IPadSearchRecord) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(record.title)
                .font(.headline)
            if let summary = record.summary {
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .padding(.vertical, DemlemeMetric.space1)
        .frame(maxWidth: .infinity, minHeight: DemlemeMetric.tapMin, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func placeholder(_ value: String) -> some View {
        Text(value)
            .foregroundStyle(DemlemeColor.label2)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .padding(DemlemeMetric.space4)
            .multilineTextAlignment(.center)
    }

    private var failedView: some View {
        VStack(spacing: DemlemeMetric.space3) {
            Text(IPadSearchText.failed)
                .multilineTextAlignment(.center)
            Button(IPadSearchText.retry) {
                Task { await store.retry() }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .padding(DemlemeMetric.space4)
    }

    private func permissionMessage(_ failure: IPadScreenFailure) -> String {
        switch failure {
        case .signInRequired: IPadSearchText.signIn
        case .forbidden: IPadSearchText.forbidden
        case .noWorkspace: IPadSearchText.noWorkspace
        case .unavailable, .request: IPadSearchText.failed
        }
    }
}
