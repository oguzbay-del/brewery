import SwiftUI

/// The recipe on the iPhone: read only, grouped list (`pane-ed` iPhone part, plan › iPhone kapsamı).
/// The figures come from the server. Editing and publishing stay on the iPad and the web.
struct RecipeReaderView: View {
    @State private var store: RecipeEditorStore
    /// The API of the calculation explanation (E51). `nil` hides the link.
    private let live: AppLive?

    init(store: RecipeEditorStore, live: AppLive? = nil) {
        _store = State(initialValue: store)
        self.live = live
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
                    explanationLink
                    boilProgramLink
                    styleGuideLink
                }
                ForEach(RecipeLineSection.allCases) { section in
                    let lines = store.lines(in: section)
                    if !lines.isEmpty {
                        Section(RecipeEditorText.catalog(section.titleKey)) {
                            ForEach(lines) { line in
                                RecipeLineRow(
                                    section: section,
                                    line: line,
                                    sharePct: store.share(of: line, in: section)
                                )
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

    /// E03 (`pane-tl`): the boil program of the version on the screen, read only.
    @ViewBuilder
    private var boilProgramLink: some View {
        if let live, let versionID = store.document?.id {
            NavigationLink {
                BoilProgramView(
                    service: LiveBoilProgramService(api: live.api, workspace: live.workspace),
                    source: .version(versionID)
                )
            } label: {
                Label(UiText.text("boil_program.title"), systemImage: "timeline.selection")
            }
            .accessibilityIdentifier("recipe_reader.boil_program")
        }
    }

    /// E38 (`pane-sg`): the style comparison of the recipe, read only.
    @ViewBuilder
    private var styleGuideLink: some View {
        if let live, let document = store.document {
            NavigationLink {
                PhoneE38StyleGuideView(
                    service: LiveIPadE38StyleGuideService(api: live.api, workspace: live.workspace),
                    recipeID: store.recipeID,
                    document: document
                )
            } label: {
                Label(UiText.text("style_comparison.title"), systemImage: "ruler")
            }
            .accessibilityIdentifier("recipe_reader.style_guide")
        }
    }

    @ViewBuilder
    private var explanationLink: some View {
        if let live, let versionID = store.document?.id {
            NavigationLink {
                PhoneE51Screen(
                    loader: LivePhoneE51Loader(api: live.api, workspace: live.workspace),
                    recipeVersionID: versionID
                )
            } label: {
                Label(PhoneMoreText.text("title_e51"), systemImage: "function")
            }
            .accessibilityIdentifier("recipe_reader.explanation")
        }
    }
}

/// The detail of a recipe row: the editor on the iPad, the read-only reader on the iPhone.
/// The device split is a layout rule; the server checks every permission.
/// `live` gives the iPad editor the recipe tools (E47, E51, E38, E18) and the iPhone reader the
/// calculation explanation (E51). `nil` hides them.
struct RecipeDetailView: View {
    let service: any RecipeEditorService
    let recipeID: String
    let isPad: Bool
    var live: AppLive?
    /// Runs after the iPad changed or deleted the recipe record.
    var onRecipeChanged: () -> Void = {}

    var body: some View {
        if isPad {
            IPadRecipeEditorView(
                store: RecipeEditorStore(service: service, recipeID: recipeID, allowsEditing: true),
                live: live,
                onRecipeChanged: onRecipeChanged
            )
        } else {
            RecipeReaderView(
                store: RecipeEditorStore(service: service, recipeID: recipeID, allowsEditing: false),
                live: live
            )
        }
    }
}
