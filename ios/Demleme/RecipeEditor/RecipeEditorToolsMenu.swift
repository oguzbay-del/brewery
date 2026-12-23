import SwiftUI

/// The recipe tools menu of the editor toolbar: it opens the other recipe screens (E47, E51).
/// Each screen reads the server. The editor calculates nothing.
struct RecipeEditorToolsMenu: View {
    let live: AppLive
    let store: RecipeEditorStore
    let document: RecipeVersionDocument

    var body: some View {
        Menu {
            scaleLink
            explanationLink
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
}

extension IPadRecipeEditorView {
    /// The tools menu shows only when the live services exist and the document is loaded.
    static func showsToolsMenu(hasLive: Bool, hasDocument: Bool) -> Bool {
        hasLive && hasDocument
    }
}

/// Text for the recipe editor tools menu. The catalog has no `recipe_editor.*` keys yet, so
/// the texts have TR and EN fallbacks here (same pattern as `RecipeEditorText`).
enum RecipeEditorToolsText {
    static var tools: String { text("tools") }
    static var scale: String { text("scale") }
    static var explanation: String { text("explanation") }

    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("recipe_editor.\(key)", locale: locale, fallback: table[key] ?? key)
    }

    static let english: [String: String] = [
        "tools": "Tools",
        "scale": "Scale",
        "explanation": "How it was calculated",
    ]

    static let turkish: [String: String] = [
        "tools": "Araçlar",
        "scale": "Ölçekle",
        "explanation": "Nasıl hesaplandı",
    ]
}
