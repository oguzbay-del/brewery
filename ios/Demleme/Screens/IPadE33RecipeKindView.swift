import SwiftUI

struct IPadE33RecipeKindView: View {
    @State private var store: IPadE33RecipeKindStore

    @MainActor
    init(service: any IPadE33RecipeKindService) {
        _store = State(initialValue: IPadE33RecipeKindStore(service: service))
    }

    var body: some View {
        NavigationStack {
            content
                .navigationTitle(Text(IPadText.state("recipe.kind.title")))
                .task { await store.load() }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .empty:
            message(IPadText.state("recipe.kind.empty"), showsRetry: false)
        case let .ready(snapshot):
            list(snapshot)
        case let .detail(snapshot, _, title):
            detail(snapshot, title: title)
        case let .permission(failure):
            message(failureText(failure), showsRetry: false)
        case let .failed(failure):
            message(failureText(failure), showsRetry: true)
        }
    }

    private func list(_ snapshot: IPadScreenSnapshot) -> some View {
        List {
            ForEach(snapshot.sections, id: \.title) { section in
                Section {
                    ForEach(section.records, id: \.id) { record in
                        Button(record.title) {
                            Task { await store.open(record: record) }
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint(Text(IPadText.state("recipe.open")))
                    }
                } header: {
                    Text(section.title)
                }
            }
        }
        .listStyle(.insetGrouped)
    }

    private func detail(_ snapshot: IPadScreenSnapshot, title: String) -> some View {
        List {
            ForEach(snapshot.sections, id: \.title) { section in
                Section {
                    ForEach(section.records, id: \.id) { record in
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(record.title)
                                .font(.headline)
                            ForEach(record.fields, id: \.label) { field in
                                HStack(alignment: .firstTextBaseline) {
                                    Text(field.label)
                                        .foregroundStyle(DemlemeColor.label2)
                                    Spacer(minLength: DemlemeMetric.space2)
                                    Text(field.value)
                                        .multilineTextAlignment(.trailing)
                                }
                            }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                } header: {
                    Text(section.title)
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(Text(title))
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(IPadText.state("close")) {
                    store.closeDetail()
                }
            }
        }
    }

    private func message(_ text: String, showsRetry: Bool) -> some View {
        VStack(spacing: DemlemeMetric.space4) {
            Text(text)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if showsRetry {
                Button(IPadText.state("retry")) {
                    Task { await store.reload() }
                }
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func failureText(_ failure: IPadScreenFailure) -> String {
        switch failure {
        case .signInRequired:
            return IPadText.state("sign_in_required")
        case .forbidden:
            return IPadText.state("forbidden")
        case .noWorkspace:
            return IPadText.state("no_workspace")
        case .unavailable:
            return IPadText.state("unavailable")
        case .request:
            return IPadText.state("request_failed")
        }
    }
}
