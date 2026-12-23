import SwiftUI

/// The recipe on the iPhone: read only, grouped list (`pane-ed` iPhone part, plan › iPhone kapsamı).
/// The figures come from the server. Editing and publishing stay on the iPad and the web.
struct RecipeReaderView: View {
    @State private var store: RecipeEditorStore

    init(store: RecipeEditorStore) {
        _store = State(initialValue: store)
    }

    var body: some View {
        content
            .navigationTitle(store.recipeName)
            .task { await store.load() }
            .accessibilityIdentifier("recipe_reader.screen")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            ProgressView(RecipeEditorText.catalog("recipe_reader.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .empty:
            ContentUnavailableView(RecipeEditorText.catalog("recipe_reader.empty"), systemImage: "book.closed")
        case .failed:
            Callout(
                tone: .error,
                title: RecipeEditorText.catalog("recipe_reader.load_error"),
                action: CalloutAction(title: RecipeEditorText.catalog("recipe_reader.retry")) {
                    Task { await store.load() }
                }
            )
            .padding(DemlemeMetric.space4)
            .frame(maxHeight: .infinity, alignment: .top)
        case .ready:
            List {
                Section {
                    RecipeVersionHeader(document: store.document)
                    RecipeFiguresPanel(figures: store.figures)
                }
                ForEach(RecipeLineSection.allCases) { section in
                    let lines = store.lines(in: section)
                    if !lines.isEmpty {
                        Section(RecipeEditorText.catalog(section.titleKey)) {
                            ForEach(lines) { line in
                                RecipeLineRow(section: section, line: line)
                            }
                        }
                    }
                }
                Section {
                    Text(RecipeEditorText.text("read_only"))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("recipe_reader.read_only_note")
                }
            }
            .listStyle(.insetGrouped)
            .refreshable { await store.load() }
        }
    }
}

/// The detail of a recipe row: the editor on the iPad, the read-only reader on the iPhone.
/// The device split is a layout rule; the server checks every permission.
/// `live` gives the iPad editor the recipe tools (E47, E51, E38, E18). `nil` hides the tools.
struct RecipeDetailView: View {
    let service: any RecipeEditorService
    let recipeID: String
    let isPad: Bool
    var live: AppLive? = nil

    var body: some View {
        if isPad {
            IPadRecipeEditorView(
                store: RecipeEditorStore(service: service, recipeID: recipeID, allowsEditing: true),
                live: live
            )
        } else {
            RecipeReaderView(store: RecipeEditorStore(service: service, recipeID: recipeID, allowsEditing: false))
        }
    }
}
