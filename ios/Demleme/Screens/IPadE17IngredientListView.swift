import Observation
import SwiftUI

/// The state of the E17 ingredient list. A newer load wins over an older one.
@MainActor
@Observable
final class IPadE17IngredientListStore {
    enum Phase: Equatable {
        case loading
        case loaded([RecipeIngredientOption])
        case empty
        case failed(IPadScreenFailure)
    }

    private(set) var phase = Phase.loading

    private let editor: any RecipeEditorService
    private var latestRequest = 0
    private var lastFilter: [String] = []

    init(editor: any RecipeEditorService) {
        self.editor = editor
    }

    func load(kind: String, query: String) async {
        latestRequest += 1
        let request = latestRequest
        // The same list stays on the screen while it loads again (a return from the detail).
        if case .loaded = phase, lastFilter == [kind, query] {} else { phase = .loading }
        lastFilter = [kind, query]
        do {
            let items = try await editor.ingredients(kind: kind, query: query)
            guard request == latestRequest else { return }
            phase = items.isEmpty ? .empty : .loaded(items)
        } catch {
            guard request == latestRequest, !Task.isCancelled else { return }
            phase = .failed(Self.failure(for: error))
        }
    }

    private static func failure(for error: any Error) -> IPadScreenFailure {
        if case RecipeEditorServiceError.noWorkspace = error { return .noWorkspace }
        return IPadScreenFailure.from(error)
    }
}

/// Screen E17: the ingredient library (sidebar section of the concept, iPad). A row opens the
/// ingredient detail. The view needs a `NavigationStack` around it.
struct IPadE17IngredientListView: View {
    private struct Request: Equatable {
        let kind: String
        let query: String
    }

    static let kinds = ["fermentable", "hop", "yeast", "misc"]

    private let detail: any IPadE17IngredientDetailService

    @State private var store: IPadE17IngredientListStore
    @State private var kind = "fermentable"
    @State private var query = ""

    @MainActor
    init(editor: any RecipeEditorService, detail: any IPadE17IngredientDetailService) {
        self.detail = detail
        _store = State(initialValue: IPadE17IngredientListStore(editor: editor))
    }

    var body: some View {
        VStack(spacing: 0) {
            kindPicker
            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(DemlemeColor.bg)
        .searchable(text: $query)
        .task(id: Request(kind: kind, query: query)) {
            await store.load(kind: kind, query: query)
        }
        .accessibilityIdentifier("screen.e17.list")
    }

    private var kindPicker: some View {
        Picker(IPadE17Text.fieldLabel("kind"), selection: $kind) {
            ForEach(Self.kinds, id: \.self) { kind in
                Text(UiText.text("inventory.kind_\(kind)")).tag(kind)
            }
        }
        .pickerStyle(.segmented)
        .padding(DemlemeMetric.space4)
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            StateView(kind: .loading, title: IPadE17Text.loading)
        case .empty:
            StateView(kind: .empty, title: IPadE17Text.emptyTitle)
        case .failed(let failure):
            StateView(
                kind: failure == .forbidden ? .permission : .error,
                title: title(for: failure),
                actionTitle: IPadE17Text.retryAction,
                action: { reload() }
            )
        case .loaded(let options):
            List(options) { option in
                NavigationLink {
                    IPadE17IngredientDetailView(recordID: option.id, service: detail)
                } label: {
                    Text(option.name)
                }
                .accessibilityIdentifier("screen.e17.row.\(option.id)")
            }
        }
    }

    private func reload() {
        Task {
            await store.load(kind: kind, query: query)
        }
    }

    private func title(for failure: IPadScreenFailure) -> String {
        switch failure {
        case .signInRequired: IPadE17Text.stateSignInRequired
        case .forbidden: IPadE17Text.stateForbidden
        case .noWorkspace: IPadE17Text.stateNoWorkspace
        case .unavailable: IPadE17Text.stateUnavailable
        case .request: IPadE17Text.stateRequestFailed
        }
    }
}
