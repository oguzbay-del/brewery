import SwiftUI

/// E01 start option "template" (`pane-wiz`, plan › Tarif sihirbazı, T3.11): search the built-in
/// templates by name and copy one into the workspace. The server makes a normal draft recipe;
/// this screen does no calculation. Texts are the `recipe_wizard.template_*` catalog keys that
/// the web uses.
struct RecipeTemplatePickerView: View {
    let store: RecipeTemplatePickerStore

    @State private var query = ""

    /// Time to wait after the last key press before the search runs (same as the web).
    private static let searchDelay: Duration = .milliseconds(250)

    var body: some View {
        List {
            Section {
                Text(UiText.text("recipe_wizard.template_description"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            listContent
            copyStatus
            Section {
                Text(UiText.text("recipe_wizard.template_source"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("recipe_templates.source")
            }
        }
        .listStyle(.insetGrouped)
        .searchable(text: $query, prompt: Text(UiText.text("recipe_wizard.template_search")))
        .navigationTitle(UiText.text("recipe_wizard.template_title"))
        .task(id: query) {
            if !query.isEmpty {
                try? await Task.sleep(for: Self.searchDelay)
                if Task.isCancelled { return }
            }
            await store.search(query)
        }
        .accessibilityIdentifier("recipe_templates.screen")
    }

    @ViewBuilder
    private var listContent: some View {
        switch store.listPhase {
        case .loading:
            ProgressView(UiText.text("recipe_wizard.template_loading"))
                .accessibilityIdentifier("recipe_templates.loading")
        case .failed:
            Callout(
                tone: .error,
                title: UiText.text("recipe_wizard.template_load_error"),
                action: CalloutAction(title: UiText.text("recipe_wizard.retry")) {
                    Task { await store.retry() }
                }
            )
            .accessibilityIdentifier("recipe_templates.error")
        case .ready:
            if store.items.isEmpty {
                Text(UiText.text("recipe_wizard.template_empty"))
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("recipe_templates.empty")
            } else {
                Section {
                    ForEach(store.items) { item in
                        row(item)
                    }
                    if store.nextCursor != nil {
                        Button(UiText.text("recipe_wizard.template_more")) {
                            Task { await store.loadMore() }
                        }
                        .buttonStyle(.gristoraSecondary)
                        .disabled(store.isLoadingMore)
                        .accessibilityIdentifier("recipe_templates.more")
                    }
                }
            }
        }
    }

    private func row(_ item: RecipeTemplateItem) -> some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(item.name)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                if let summary = item.summary, !summary.isEmpty {
                    Text(summary)
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                        .lineLimit(3)
                }
                if let figures = Self.figures(item) {
                    Text(figures)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
                if !item.complete {
                    Text(UiText.text("recipe_wizard.template_incomplete"))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            Spacer(minLength: DemlemeMetric.space2)
            if store.copyPhase == .copying(templateID: item.id) {
                ProgressView(UiText.text("daily.loading"))
            } else {
                Button(UiText.text("recipe_wizard.template_copy")) {
                    Task { await store.copy(item.id) }
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(store.isCopying)
                .accessibilityLabel(UiText.text("recipe_wizard.template_copy_named", ["name": item.name]))
                .accessibilityIdentifier("recipe_templates.copy.\(item.id)")
            }
        }
        .accessibilityIdentifier("recipe_templates.row.\(item.id)")
    }

    @ViewBuilder
    private var copyStatus: some View {
        switch store.copyPhase {
        case .idle:
            EmptyView()
        case .copying:
            Text(UiText.text("recipe_wizard.template_copying"))
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityIdentifier("recipe_templates.copying")
        case let .failed(_, forbidden):
            Callout(
                tone: .error,
                title: UiText.text(forbidden ? "recipe_draft.permission_denied" : "recipe_wizard.template_copy_failed"),
                action: forbidden ? nil : CalloutAction(title: UiText.text("recipe_wizard.retry")) {
                    Task { await store.retryCopy() }
                }
            )
            .accessibilityIdentifier("recipe_templates.copy_error")
        }
    }

    /// The source values line, as the server sent them. Display only.
    static func figures(_ item: RecipeTemplateItem, locale: KatalogLocale = .device) -> String? {
        guard let og = item.sourceOG, let ibu = item.sourceIBU else { return nil }
        let identifier = Locale(identifier: locale.rawValue)
        let ogText = og.formatted(.number.precision(.fractionLength(3)).locale(identifier))
        let ibuText = ibu.formatted(.number.precision(.fractionLength(0)).locale(identifier))
        return UiText.text(
            "recipe_wizard.template_figures",
            ["og": ogText, "ibu": ibuText],
            locale: locale
        )
    }
}

/// The template flow in a sheet: the picker, then the new draft. The iPad opens the recipe
/// editor (E02); the iPhone opens the read-only recipe (plan › iPhone kapsamı).
struct RecipeTemplateSheet: View {
    let templates: any RecipeTemplateService
    let editor: any RecipeEditorService
    let isPad: Bool
    /// Runs after a copy, so the host can reload its recipe list.
    var onCopied: (CopiedRecipe) -> Void = { _ in }

    @Environment(\.dismiss) private var dismiss
    @State private var store: RecipeTemplatePickerStore?

    var body: some View {
        NavigationStack {
            content
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(UiText.text(store?.copied == nil ? "recipe_wizard.cancel" : "batches.close")) {
                            dismiss()
                        }
                        .accessibilityIdentifier("recipe_templates.close")
                    }
                }
        }
        .task {
            if store == nil { store = RecipeTemplatePickerStore(service: templates) }
        }
        .onChange(of: store?.copied) { _, copied in
            if let copied { onCopied(copied) }
        }
    }

    @ViewBuilder
    private var content: some View {
        if let store {
            if let copied = store.copied {
                RecipeDetailView(service: editor, recipeID: copied.recipeID, isPad: isPad)
            } else {
                RecipeTemplatePickerView(store: store)
            }
        } else {
            ProgressView(UiText.text("daily.loading"))
        }
    }
}

/// Live services for the E01 "start from template" action (T3.11).
struct RecipeTemplateFlow: Sendable {
    let templates: any RecipeTemplateService
    let editor: any RecipeEditorService
}

/// The iPad E01 button that opens the template flow in a sheet.
struct RecipeTemplateStartButton: View {
    let flow: RecipeTemplateFlow

    @State private var isPresented = false

    var body: some View {
        Button {
            isPresented = true
        } label: {
            Label(UiText.text("recipe_wizard.start_template"), systemImage: "doc.on.doc")
        }
        .buttonStyle(.gristoraPrimary)
        .accessibilityIdentifier("ipad.e01.start_template")
        .sheet(isPresented: $isPresented) {
            RecipeTemplateSheet(templates: flow.templates, editor: flow.editor, isPad: true)
        }
    }
}
