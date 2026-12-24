import SwiftUI

/// E01 (`pane-wiz`) on the iPad: the blank recipe form sheet. A create opens the recipe editor.
struct BlankRecipeSheet: View {
    let live: AppLive

    @Environment(\.dismiss) private var dismiss
    @State private var store: BlankRecipeStore

    init(live: AppLive) {
        self.live = live
        let service = LiveBlankRecipeService(api: live.api, workspace: live.workspace)
        _store = State(initialValue: BlankRecipeStore(service: service))
    }

    var body: some View {
        NavigationStack {
            DailyLoadView(load: store.load, retry: { Task { await store.loadOptions() } }, content: { form($0) })
                .navigationTitle(UiText.text("recipe_wizard.title"))
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { toolbar }
                .task { await store.loadOptions() }
                .navigationDestination(item: $store.createdRecipeID) { recipeID in
                    RecipeDetailView(
                        service: LiveRecipeEditorService(api: live.api, workspace: live.workspace),
                        recipeID: recipeID,
                        isPad: true,
                        live: live
                    )
                }
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(UiText.text("recipe_wizard.cancel")) { dismiss() }
                .accessibilityIdentifier("ipad.e01.blank.cancel")
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(UiText.text("recipe_wizard.create_draft")) {
                Task { await store.create() }
            }
            .disabled(store.isCreating || store.createdRecipeID != nil)
            .accessibilityIdentifier("ipad.e01.blank.create")
        }
    }

    private func form(_ options: BlankRecipeOptions) -> some View {
        Form {
            if let problem = store.problem {
                Callout(tone: .error, title: problem.message)
            }
            if store.createFailed {
                Callout(tone: .error, title: UiText.text("daily.save_failed"))
            }
            choices(options)
            targets
            Section {
                TextField(UiText.text("recipe_wizard.name_label"), text: $store.draft.name)
            }
        }
    }

    @ViewBuilder
    private func choices(_ options: BlankRecipeOptions) -> some View {
        Section {
            Picker(UiText.text("recipe_wizard.kind_label"), selection: $store.draft.kind) {
                Text(UiText.text("recipe_wizard.select_placeholder")).tag("")
                ForEach(BlankRecipeDraft.kinds, id: \.self) { kind in
                    Text(UiText.text("recipe_wizard.kind_\(kind)")).tag(kind)
                }
            }
            picker("recipe_wizard.equipment_label", options.equipment, $store.draft.equipmentID)
            picker("recipe_wizard.style_guide_label", options.guides, $store.draft.guideID)
                .onChange(of: store.draft.guideID) { store.draft.styleID = "" }
            if !store.draft.guideID.isEmpty {
                picker("recipe_wizard.style_label", options.styles(of: store.draft.guideID), $store.draft.styleID)
            }
        }
    }

    private func picker(
        _ titleKey: String,
        _ options: [BlankRecipeOption],
        _ selection: Binding<String>
    ) -> some View {
        Picker(UiText.text(titleKey), selection: selection) {
            Text(UiText.text("recipe_wizard.select_placeholder")).tag("")
            ForEach(options) { option in
                Text(option.name).tag(option.id)
            }
        }
    }

    private var targets: some View {
        Section(UiText.text("daily.recipe_targets")) {
            field("recipe_wizard.batch_volume_label", unit: "l", text: $store.draft.batchVolume)
            if store.draft.equipmentID.isEmpty {
                field("recipe_wizard.efficiency_label", unit: nil, text: $store.draft.efficiency)
            }
            field("recipe_wizard.original_gravity_label", unit: "sg", text: $store.draft.originalGravity)
            field("recipe_wizard.bitterness_label", unit: nil, text: $store.draft.bitterness)
            field("recipe_wizard.color_label", unit: "srm", text: $store.draft.color)
        }
    }

    private func field(_ titleKey: String, unit: String?, text: Binding<String>) -> some View {
        let symbol = unit.map { " (\(UiText.unitSymbol($0)))" } ?? ""
        return TextField(UiText.text(titleKey) + symbol, text: text)
            .keyboardType(.decimalPad)
    }
}

/// The "blank recipe" toolbar button of the E01 pane.
struct BlankRecipeToolbar: ViewModifier {
    let live: AppLive?
    let isShown: Bool

    @State private var isPresented = false

    init(live: AppLive?, isShown: Bool) {
        self.live = live
        self.isShown = isShown
    }

    func body(content: Content) -> some View {
        content
            .toolbar {
                if isShown, live != nil {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            isPresented = true
                        } label: {
                            Label(UiText.text("daily.recipe_blank"), systemImage: "plus")
                        }
                        .accessibilityIdentifier("ipad.e01.blank")
                    }
                }
            }
            .sheet(isPresented: $isPresented) {
                if let live {
                    BlankRecipeSheet(live: live)
                        .presentationSizing(.form)
                }
            }
    }
}
