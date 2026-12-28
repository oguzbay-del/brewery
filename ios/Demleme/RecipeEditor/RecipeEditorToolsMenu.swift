import SwiftUI

/// The recipe tools menu of the editor toolbar: it opens the other recipe screens (E47, E51, E38, E18, E46).
/// Each screen reads the server. The editor calculates nothing.
struct RecipeEditorToolsMenu: View {
    let live: AppLive
    let store: RecipeEditorStore
    let document: RecipeVersionDocument

    var body: some View {
        Menu {
            scaleLink
            boilProgramLink
            explanationLink
            styleFitLink
            compareLink
            startBatchLink
        } label: {
            Label(RecipeEditorToolsText.tools, systemImage: "wrench.and.screwdriver")
        }
        .accessibilityIdentifier("recipe_editor.tools")
    }

    private var scaleLink: some View {
        NavigationLink {
            RecipeScaleScreen(
                recipeVersionID: document.id,
                service: LiveRecipeScaleService(api: live.api, workspace: live.workspace)
            )
        } label: {
            Label(RecipeEditorToolsText.scale, systemImage: "arrow.up.left.and.arrow.down.right")
        }
        .accessibilityIdentifier("recipe_editor.scale")
    }

    /// E03 (`pane-tl`): the boil program of the version on the screen, read only.
    private var boilProgramLink: some View {
        NavigationLink {
            BoilProgramView(
                service: LiveBoilProgramService(api: live.api, workspace: live.workspace),
                source: .version(document.id)
            )
        } label: {
            Label(UiText.text("boil_program.title"), systemImage: "timeline.selection")
        }
        .accessibilityIdentifier("recipe_editor.boil_program")
    }

    private var explanationLink: some View {
        NavigationLink {
            HowCalculatedScreen(
                recipeVersionID: document.id,
                service: LiveRecipeCalculationExplanationService(api: live.api, workspace: live.workspace)
            )
        } label: {
            Label(RecipeEditorToolsText.explanation, systemImage: "function")
        }
        .accessibilityIdentifier("recipe_editor.explanation")
    }

    private var styleFitLink: some View {
        NavigationLink {
            IPadE38StyleGuideView(
                store: IPadE38StyleGuideStore(
                    service: LiveIPadE38StyleGuideService(api: live.api, workspace: live.workspace),
                    recipeID: store.recipeID
                )
            )
        } label: {
            Label(RecipeEditorToolsText.styleFit, systemImage: "ruler")
        }
        .accessibilityIdentifier("recipe_editor.style_fit")
    }

    /// Compares the approved version with the saved draft. It shows only when both exist.
    @ViewBuilder
    private var compareLink: some View {
        if let approved = store.approvedVersionID, let draft = store.draftVersionID, approved != draft {
            NavigationLink {
                IPadE18CompareView(
                    service: LiveIPadE18CompareService(api: live.api, workspace: live.workspace),
                    fromVersionID: approved,
                    toVersionID: draft
                )
                .navigationTitle(RecipeEditorToolsText.compare)
            } label: {
                Label(RecipeEditorToolsText.compare, systemImage: "arrow.left.arrow.right")
            }
            .accessibilityIdentifier("recipe_editor.compare")
        }
    }

    /// `batch_create` accepts only an approved version.
    @ViewBuilder
    private var startBatchLink: some View {
        if IPadRecipeEditorView.canStartBatch(status: document.status, hasLive: true) {
            NavigationLink {
                BatchStartScreen(
                    recipeVersionID: document.id,
                    service: LiveBatchStartService(api: live.api, workspace: live.workspace)
                )
            } label: {
                Label(ProductScreenCopy.title(.e46), systemImage: "play.circle")
            }
            .accessibilityIdentifier("recipe_editor.start_batch")
        }
    }
}

extension IPadRecipeEditorView {
    /// The tools menu shows only when the live services exist and the document is loaded.
    static func showsToolsMenu(hasLive: Bool, hasDocument: Bool) -> Bool {
        hasLive && hasDocument
    }

    /// The batch start entry shows only with the live services and an approved version.
    static func canStartBatch(status: String?, hasLive: Bool) -> Bool {
        hasLive && status == "approved"
    }
}

/// Text for the recipe editor tools menu. The catalog has no `recipe_editor.*` keys yet, so
/// the texts have TR and EN fallbacks here (same pattern as `RecipeEditorText`).
enum RecipeEditorToolsText {
    static var tools: String { text("tools") }
    static var scale: String { text("scale") }
    static var explanation: String { text("explanation") }
    static var styleFit: String { text("style_fit") }
    static var compare: String { text("compare") }

    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("recipe_editor.\(key)", locale: locale, fallback: table[key] ?? key)
    }

    static let english: [String: String] = [
        "tools": "Tools",
        "scale": "Scale",
        "explanation": "How it was calculated",
        "style_fit": "Style fit",
        "compare": "Compare versions",
    ]

    static let turkish: [String: String] = [
        "tools": "Araçlar",
        "scale": "Ölçekle",
        "explanation": "Nasıl hesaplandı",
        "style_fit": "Stil uyumu",
        "compare": "Sürümleri karşılaştır",
    ]
}
