import Foundation
import Observation
import SwiftUI

/// E01 (`pane-wiz`) on the iPhone: the compact recipe wizard of Home mode.
///
/// `recipe_create` makes the recipe with its first draft. `recipe_version_create` runs only when
/// the answer has no draft. The figures come from `recipe_version_calculate`; the app calculates
/// nothing.
@MainActor
@Observable
final class LivePhoneE01Wizard {
    enum Phase: Equatable {
        case editing
        case creating
        case created
        case failed
    }

    private(set) var phase = Phase.editing
    private(set) var recipeName = ""
    private(set) var figures: [RecipeFigure] = []

    private let api: APIClient
    private let workspace: WorkspaceResolver
    /// The key of the last create that did not succeed. A retry with the same name uses it again,
    /// so the server does not make a second recipe.
    private var pending: (name: String, key: String)?

    init(api: APIClient, workspace: WorkspaceResolver) {
        self.api = api
        self.workspace = workspace
    }

    func presentation(locale: KatalogLocale = .device) -> PhoneE01E11Presentation {
        var fields: [PhoneE01E11Field] = []
        var actions: [PhoneE01E11ActionItem] = []
        if phase == .created {
            let nameLabel = UiText.text("recipe_wizard.name_label", locale: locale)
            fields.append(PhoneE01E11Field(id: "name", label: nameLabel, value: recipeName))
            fields += figures.map {
                PhoneE01E11Field(
                    id: $0.id,
                    label: RecipeEditorText.catalog($0.labelKey, locale: locale),
                    value: $0.text(locale: locale)
                )
            }
        } else {
            let create = UiText.text("recipe_wizard.create_draft", locale: locale)
            actions.append(PhoneE01E11ActionItem(action: .startRecipeWizard, label: create))
        }
        return PhoneE01E11Presentation(
            screen: .e01,
            title: UiText.text("recipe_wizard.title", locale: locale),
            fields: fields,
            actions: actions
        )
    }

    /// Runs one wizard action. The iPhone wizard handles `startRecipeWizard` only.
    func perform(_ action: PhoneE01E11Action, name: String) async {
        guard action == .startRecipeWizard, phase == .editing || phase == .failed else { return }
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        phase = .creating
        do {
            let header = try await create(name: trimmed)
            pending = nil
            recipeName = header.name
            figures = await serverFigures(header)
            phase = .created
        } catch {
            phase = .failed
        }
    }

    private func create(name: String) async throws -> RecipeHeader {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw RecipeEditorServiceError.noWorkspace
        }
        let key = pending.flatMap { $0.name == name ? $0.key : nil } ?? UUID().uuidString.lowercased()
        pending = (name, key)
        let api = api
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await APIClient.withHeaders(idempotencyKey: key) {
                try await api.client.recipe_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(.init(name: name))
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw RecipeEditorServiceError.unreadableResponse
        }
        return try RecipeHeader.decode(data)
    }

    /// The figures of the draft. The recipe exists at this point, so a failed calculation gives
    /// no figure and is not an error of the wizard.
    private func serverFigures(_ header: RecipeHeader) async -> [RecipeFigure] {
        let editor = LiveRecipeEditorService(api: api, workspace: workspace)
        do {
            let versionID: String
            if let draft = header.draftVersionID {
                versionID = draft
            } else {
                versionID = try await editor.startDraft(recipeID: header.id).id
            }
            return try await editor.calculate(versionID: versionID).figures
        } catch {
            return []
        }
    }
}

/// The wrapper of the compact wizard. Show it in a sheet. `onCreated` runs after a create, so the
/// caller can load its list again.
struct LivePhoneE01WizardView: View {
    let onCreated: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var model: LivePhoneE01Wizard
    @State private var name = ""
    @State private var asksName = false

    init(api: APIClient, workspace: WorkspaceResolver, onCreated: @escaping () -> Void) {
        self.onCreated = onCreated
        _model = State(initialValue: LivePhoneE01Wizard(api: api, workspace: workspace))
    }

    var body: some View {
        NavigationStack {
            PhoneE01E11CompactView(
                presentation: model.presentation(),
                mode: .home,
                perform: { _ in asksName = true }
            )
            .disabled(model.phase == .creating)
            .overlay {
                if model.phase == .creating {
                    ProgressView(UiText.text("daily.loading"))
                }
            }
            .safeAreaInset(edge: .bottom) { failure }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("recipe_wizard.cancel")) { dismiss() }
                        .accessibilityIdentifier("phone.e01.close")
                }
            }
            .alert(UiText.text("recipe_wizard.name_label"), isPresented: $asksName) {
                TextField(UiText.text("recipe_wizard.name_label"), text: $name)
                Button(UiText.text("recipe_wizard.create_draft")) { create() }
                Button(UiText.text("recipe_wizard.cancel"), role: .cancel) {}
            }
        }
    }

    @ViewBuilder
    private var failure: some View {
        if model.phase == .failed {
            Callout(tone: .error, title: Self.failureText())
                .padding(DemlemeMetric.space4)
                .accessibilityIdentifier("phone.e01.error")
        }
    }

    private func create() {
        Task {
            await model.perform(.startRecipeWizard, name: name)
            if model.phase == .created {
                onCreated()
            }
        }
    }

    static func failureText(locale: KatalogLocale = .device) -> String {
        local(
            "e01_create_failed",
            turkish: "Tarif oluşturulamadı.",
            english: "The recipe was not created.",
            locale: locale
        )
    }

    /// The catalog key wins when it exists; the caller gives both fallback texts until then.
    private static func local(_ key: String, turkish: String, english: String, locale: KatalogLocale) -> String {
        UiText.text("phone_more.\(key)", locale: locale, fallback: locale == .tr ? turkish : english)
    }
}
