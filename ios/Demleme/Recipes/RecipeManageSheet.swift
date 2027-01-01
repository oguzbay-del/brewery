import SwiftUI

/// The message of a refused recipe action (E11).
enum RecipeActionFailureText {
    static func message(_ failure: TankWriteFailure, locale: KatalogLocale = .device) -> String {
        if failure.codes.contains("folder_not_empty") {
            return RecordText.text("recipe_organization.not_empty", locale: locale)
        }
        if failure.codes.contains("already_exists") {
            return RecordText.text("recipe_organization.exists", locale: locale)
        }
        let key = switch failure.status {
        case 401, 403: "recipe_actions.denied"
        case 409: "recipe_actions.locked"
        case 412: "recipe_actions.stale"
        default: "recipe_actions.failed"
        }
        return UiText.text(key, locale: locale)
    }
}

/// E11 on the iPad: favorite, name, folder, tags and deletion of one recipe. Each choice is saved
/// at once. The favorite mark is personal; the other actions need `recipe.edit`.
struct RecipeManageSheet: View {
    let service: any RecipeOrganizationService
    let recipeID: String
    /// Runs after a saved change, with the current name.
    let onChanged: (String) -> Void
    let onDeleted: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var loader = RecordLoader<Content>()
    @State private var writer = RecordWriter()
    @State private var canEdit = false
    @State private var name = ""
    @State private var confirmsDelete = false

    private struct Content: Equatable, Sendable {
        let recipe: ManagedRecipe
        let organization: RecipeOrganization
    }

    var body: some View {
        NavigationStack {
            DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { form($0) })
                .navigationTitle(UiText.text("recipe_actions.manage"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(UiText.text("equipment.close")) { dismiss() }
                            .accessibilityIdentifier("e11.manage.close")
                    }
                }
        }
        .task {
            canEdit = await service.canEdit()
            await load()
        }
        .accessibilityIdentifier("e11.manage")
    }

    private func form(_ content: Content) -> some View {
        Form {
            if let failure = writer.failure {
                Callout(tone: .error, title: RecipeActionFailureText.message(failure))
                    .accessibilityIdentifier("e11.manage.error")
            }
            Section {
                favoriteButton(content.recipe)
            }
            if canEdit {
                nameSection(content.recipe)
                Section {
                    folderPicker(content)
                }
                tagSection(content)
                deleteSection(content.recipe)
            }
        }
        .disabled(writer.isSaving)
    }

    private func favoriteButton(_ recipe: ManagedRecipe) -> some View {
        Button {
            let isFavorite = !recipe.isFavorite
            run { service in try await service.setFavorite(isFavorite, recipeID: recipe.id) }
        } label: {
            Label(
                UiText.text(recipe.isFavorite ? "recipe_actions.remove_favorite" : "recipe_actions.add_favorite"),
                systemImage: recipe.isFavorite ? "star.fill" : "star"
            )
        }
        .accessibilityIdentifier("e11.manage.favorite")
    }

    private func nameSection(_ recipe: ManagedRecipe) -> some View {
        Section(UiText.text("recipe_actions.name")) {
            TextField(UiText.text("recipe_actions.name"), text: $name)
                .accessibilityIdentifier("e11.manage.name")
            if name.nonEmpty == nil {
                Text(UiText.text("recipe_actions.name_required"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.red)
            }
            Button(UiText.text("recipe_actions.rename")) {
                guard let next = name.nonEmpty else { return }
                update(recipe, ["name": .text(next)])
            }
            .disabled(name.nonEmpty == nil || name.nonEmpty == recipe.name)
            .accessibilityIdentifier("e11.manage.rename")
        }
    }

    private func folderPicker(_ content: Content) -> some View {
        let recipe = content.recipe
        let selection = Binding<String>(
            get: { recipe.folderId ?? "" },
            set: { id in update(recipe, ["folder_id": id.isEmpty ? .null : .text(id)]) }
        )
        return Picker(UiText.text("recipe_actions.folder"), selection: selection) {
            Text(UiText.text("recipe_actions.no_folder")).tag("")
            ForEach(content.organization.folders) { folder in
                Text(folder.name).tag(folder.id)
            }
        }
        .accessibilityIdentifier("e11.manage.folder")
    }

    private func tagSection(_ content: Content) -> some View {
        Section(UiText.text("recipe_actions.tags")) {
            if content.organization.tags.isEmpty {
                Text(UiText.text("recipe_actions.no_tags"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(content.organization.tags) { tag in
                Toggle(tag.name, isOn: tagBinding(tag, recipe: content.recipe))
                    .accessibilityIdentifier("e11.manage.tag.\(tag.id)")
            }
        }
    }

    private func tagBinding(_ tag: RecipeOrganizationItem, recipe: ManagedRecipe) -> Binding<Bool> {
        Binding(
            get: { recipe.tagIds.contains(tag.id) },
            set: { isOn in
                run { service in try await service.setTag(tag.id, isOn: isOn, recipeID: recipe.id) }
            }
        )
    }

    private func deleteSection(_ recipe: ManagedRecipe) -> some View {
        Section {
            Button(role: .destructive) {
                confirmsDelete = true
            } label: {
                Label(UiText.text("recipe_actions.delete"), systemImage: "trash")
            }
            .accessibilityIdentifier("e11.manage.delete")
            .confirmationDialog(
                UiText.text("recipe_actions.delete_title", ["name": recipe.name]),
                isPresented: $confirmsDelete,
                titleVisibility: .visible
            ) {
                Button(UiText.text("recipe_actions.delete_confirm"), role: .destructive) {
                    Task { await delete(recipe) }
                }
            } message: {
                Text(UiText.text("recipe_actions.delete_body"))
            }
        }
    }

    private func load() async {
        let service = service
        let recipeID = recipeID
        await loader.run {
            Content(
                recipe: try await service.recipe(id: recipeID),
                organization: try await service.organization()
            )
        }
        if case let .ready(content) = loader.load { name = content.recipe.name }
    }

    private func update(_ recipe: ManagedRecipe, _ fields: [String: RecordValue]) {
        run { service in
            try await service.updateRecipe(id: recipe.id, version: recipe.version, fields: fields)
        }
    }

    /// Sends one action and reads the recipe again: the next action needs the new version.
    private func run(_ action: @escaping @Sendable (any RecipeOrganizationService) async throws -> Void) {
        let service = service
        Task {
            let isSaved = await writer.run { try await action(service) }
            if isSaved || writer.failure?.status == 412 { await load() }
            if isSaved, case let .ready(content) = loader.load { onChanged(content.recipe.name) }
        }
    }

    private func delete(_ recipe: ManagedRecipe) async {
        let service = service
        guard await writer.run({ try await service.deleteRecipe(id: recipe.id, version: recipe.version) }) else {
            if writer.failure?.status == 412 { await load() }
            return
        }
        onDeleted()
        dismiss()
    }
}
