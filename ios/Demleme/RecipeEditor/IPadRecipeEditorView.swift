import SwiftUI

/// E02 (`pane-ed`) on the iPad: the draft lines by section, the server figures in the inspector,
/// save with `recipe_version_update` and publish with `recipe_version_publish` (T3.9).
/// The tools menu (`RecipeEditorToolsMenu`) opens the other recipe screens.
struct IPadRecipeEditorView: View {
    @State private var store: RecipeEditorStore
    @State private var editing: EditTarget?
    @State private var confirmingPublish = false
    @State private var changeNote = ""
    @State private var adjusting = false
    /// The sheet for the folder, tags, name and deletion of the recipe (E11).
    @State private var managing = false
    @State private var isDeleted = false
    @Environment(\.dismiss) private var dismiss
    @Environment(\.horizontalSizeClass) private var sizeClass
    /// The live services for the recipe tools. `nil` hides the tools menu.
    var live: AppLive?
    /// Runs after a new name, folder or tag, and after a deletion.
    private let onRecipeChanged: () -> Void

    /// The sheet target: a new line in a section or a line to change.
    private struct EditTarget: Identifiable {
        let section: RecipeLineSection
        let line: RecipeLine?
        var id: String { "\(section.rawValue).\(line?.id ?? "new")" }
    }

    init(store: RecipeEditorStore, live: AppLive? = nil, onRecipeChanged: @escaping () -> Void = {}) {
        _store = State(initialValue: store)
        self.live = live
        self.onRecipeChanged = onRecipeChanged
    }

    var body: some View {
        Group {
            if isDeleted {
                StateView(kind: .empty, title: RecordText.text("record.deleted", ["name": store.recipeName]))
                    .accessibilityIdentifier("recipe_editor.deleted")
            } else {
                editor
            }
        }
        // Outside of the editor: the sheet stays open while the deleted recipe leaves the screen.
        .sheet(isPresented: $managing, onDismiss: { if isDeleted { dismiss() } }, content: { manageSheet })
    }

    private var editor: some View {
        content
            .navigationTitle(store.recipeName)
            .task { await store.loadIfNeeded() }
            .toolbar { toolsMenu }
            .toolbar { adjustButton }
            .toolbar { manageButton }
            .sheet(isPresented: $adjusting) { TargetAdjustSheet(store: store) }
            .sheet(item: $editing) { target in
                RecipeLineEditorSheet(
                    section: target.section,
                    line: target.line,
                    search: { query in try await store.searchIngredients(in: target.section, query: query) },
                    onSave: { line in
                        if target.line == nil {
                            store.add(line, to: target.section)
                        } else {
                            store.update(line, in: target.section)
                        }
                    }
                )
            }
            .alert(RecipeEditorText.text("publish_title"), isPresented: $confirmingPublish) {
                TextField(RecipeEditorText.catalog("recipe_draft.change_note"), text: $changeNote)
                Button(RecipeEditorText.catalog("recipe_draft.cancel"), role: .cancel) {}
                Button(RecipeEditorText.text("publish")) {
                    Task { await store.publish(changeNote: changeNote) }
                }
            } message: {
                Text(RecipeEditorText.text("publish_message"))
            }
            .accessibilityIdentifier("recipe_editor.screen")
        .newRetryDraft("recipe_version_create", "recipe_version_publish")
    }

    /// The recipe tools menu. It shows only with the live services and a loaded document.
    @ToolbarContentBuilder
    private var toolsMenu: some ToolbarContent {
        if Self.showsToolsMenu(hasLive: live != nil, hasDocument: store.document != nil),
           let live,
           let document = store.document {
            ToolbarItem(placement: .topBarTrailing) {
                RecipeEditorToolsMenu(live: live, store: store, document: document)
            }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            ProgressView(RecipeEditorText.catalog("recipe_reader.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .empty:
            ContentUnavailableView(RecipeEditorText.text("empty"), systemImage: "book.closed")
        case .failed:
            Callout(
                tone: .error,
                title: RecipeEditorText.text("load_error"),
                action: CalloutAction(title: RecipeEditorText.text("retry")) { Task { await store.load() } }
            )
            .padding(DemlemeMetric.space4)
            .frame(maxHeight: .infinity, alignment: .top)
        case .ready:
            if sizeClass == .compact {
                ScrollView {
                    VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                        RecipeInspectorColumn(store: store, live: live)
                        editorColumn
                    }
                    .padding(DemlemeMetric.space4)
                }
            } else {
                HStack(alignment: .top, spacing: 0) {
                    ScrollView {
                        editorColumn.padding(DemlemeMetric.space4)
                    }
                    Divider()
                    ScrollView {
                        RecipeInspectorColumn(store: store, live: live).padding(DemlemeMetric.space4)
                    }
                    .frame(width: 300)
                    .background(DemlemeColor.card)
                }
            }
        }
    }

    private var editorColumn: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            RecipeVersionHeader(document: store.document)
            if store.isLocked {
                Callout(tone: .warning, title: RecipeEditorText.text("locked"))
            }
            Picker(RecipeEditorText.catalog("recipe_reader.ingredients"), selection: $store.selectedSection) {
                ForEach(RecipeLineSection.allCases) { section in
                    Text(RecipeEditorText.catalog(section.titleKey)).tag(section)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("recipe_editor.sections")
            linesTable(store.selectedSection)
            if store.canEdit {
                Button {
                    editing = EditTarget(section: store.selectedSection, line: nil)
                } label: {
                    Label(RecipeEditorText.text("add_line"), systemImage: "plus")
                }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("recipe_editor.add_line")
            }
            writeStatus
            actionBar
        }
    }

    @ViewBuilder
    private func linesTable(_ section: RecipeLineSection) -> some View {
        let lines = store.lines(in: section)
        if lines.isEmpty {
            Text(RecipeEditorText.catalog("recipe_reader.no_ingredients"))
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityIdentifier("recipe_editor.no_lines")
        } else {
            VStack(spacing: 0) {
                ForEach(lines) { line in
                    RecipeLineRow(section: section, line: line, sharePct: store.share(of: line, in: section))
                        .padding(.vertical, DemlemeMetric.space2)
                        .contentShape(Rectangle())
                        .onTapGesture {
                            if store.canEdit { editing = EditTarget(section: section, line: line) }
                        }
                        .contextMenu { lineMenu(section, line) }
                        .accessibilityAction(named: Text(RecipeEditorText.text("edit_line"))) {
                            if store.canEdit { editing = EditTarget(section: section, line: line) }
                        }
                        .accessibilityAction(named: Text(RecipeEditorText.text("remove_line"))) {
                            store.remove(lineID: line.id, from: section)
                        }
                        .accessibilityIdentifier("recipe_editor.line.\(line.id)")
                    Divider()
                }
            }
            .padding(.horizontal, DemlemeMetric.space3)
            .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
        }
    }

    @ViewBuilder
    private func lineMenu(_ section: RecipeLineSection, _ line: RecipeLine) -> some View {
        if store.canEdit {
            Button {
                editing = EditTarget(section: section, line: line)
            } label: {
                Label(RecipeEditorText.text("edit_line"), systemImage: "pencil")
            }
            Button(role: .destructive) {
                store.remove(lineID: line.id, from: section)
            } label: {
                Label(RecipeEditorText.text("remove_line"), systemImage: "trash")
            }
        }
    }

    @ViewBuilder
    private var writeStatus: some View {
        switch store.writeState {
        case .idle:
            if store.hasChanges {
                Text(RecipeEditorText.text("unsaved"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
        case .saving:
            ProgressView(RecipeEditorText.catalog("recipe_draft.saving"))
        case .publishing:
            ProgressView(RecipeEditorText.text("publishing"))
        case .saved:
            Label(RecipeEditorText.catalog("recipe_draft.saved"), systemImage: "checkmark.circle")
                .foregroundStyle(DemlemeColor.label2)
        case .published:
            Label(RecipeEditorText.text("published"), systemImage: "checkmark.seal")
                .foregroundStyle(DemlemeColor.label2)
        case .conflict:
            RecipeConflictCallout(store: store)
        case let .failed(code):
            Callout(
                tone: .error,
                title: RecipeEditorText.catalog(
                    code == "forbidden" ? "recipe_draft.permission_denied" : "recipe_draft.save_failed"
                ),
                message: RecipeEditorText.text("failed")
            )
            .accessibilityIdentifier("recipe_editor.error")
        }
    }

    private var actionBar: some View {
        HStack(spacing: DemlemeMetric.space3) {
            if store.canEdit, store.hasChanges {
                Button(RecipeEditorText.text("discard")) { store.discardChanges() }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("recipe_editor.discard")
                Button(RecipeEditorText.catalog("recipe_draft.save")) { Task { await store.save() } }
                    .buttonStyle(.gristoraPrimary)
                    .accessibilityIdentifier("recipe_editor.save")
            }
            if store.canPublish {
                Button(RecipeEditorText.text("publish")) {
                    changeNote = ""
                    confirmingPublish = true
                }
                .modifier(MainActionStyle(isMain: !(store.canEdit && store.hasChanges)))
                .accessibilityIdentifier("recipe_editor.publish")
            }
            if store.canStartDraft {
                Button(RecipeEditorText.text("start_draft")) { Task { await store.startDraft() } }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("recipe_editor.start_draft")
            }
        }
    }
}

/// The `412` choice: use the server version or reapply the local changes.
struct RecipeConflictCallout: View {
    let store: RecipeEditorStore

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Callout(tone: .warning, title: RecipeEditorText.catalog("recipe_draft.conflict"))
            HStack(spacing: DemlemeMetric.space3) {
                Button(RecipeEditorText.catalog("recipe_draft.discard_changes")) {
                    Task { await store.useServerVersion() }
                }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("recipe_editor.use_server")
                Button(RecipeEditorText.catalog("recipe_draft.reapply_changes")) {
                    Task { await store.reapplyChanges() }
                }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("recipe_editor.reapply")
            }
        }
        .accessibilityIdentifier("recipe_editor.conflict")
    }
}

private extension IPadRecipeEditorView {
    /// Target adjustment: only for a draft that this user can change.
    @ToolbarContentBuilder
    var adjustButton: some ToolbarContent {
        if store.canEdit {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    adjusting = true
                } label: {
                    Label(TargetAdjustText.text("title"), systemImage: "target")
                }
                .accessibilityIdentifier("recipe_editor.adjust")
            }
        }
    }

    /// Folder, tags, favorite, name and deletion (E11). The sheet checks the permission.
    @ToolbarContentBuilder
    var manageButton: some ToolbarContent {
        if live != nil {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    managing = true
                } label: {
                    Label(UiText.text("recipe_actions.manage"), systemImage: "folder")
                }
                .accessibilityIdentifier("recipe_editor.manage")
            }
        }
    }

    @ViewBuilder
    var manageSheet: some View {
        if let live {
            RecipeManageSheet(
                service: LiveRecipeOrganizationService(api: live.api, workspace: live.workspace),
                recipeID: store.recipeID,
                onChanged: { name in
                    store.showName(name)
                    onRecipeChanged()
                },
                onDeleted: {
                    isDeleted = true
                    onRecipeChanged()
                }
            )
        }
    }
}
