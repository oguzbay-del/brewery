import SwiftUI

/// Adds a line from the ingredient library or changes the amount and time of a line (E02).
/// The server copies the other properties of a library ingredient and calculates the figures.
struct RecipeLineEditorSheet: View {
    let section: RecipeLineSection
    /// The line to change, or `nil` to add a new line.
    let line: RecipeLine?
    let search: (String) async throws -> [RecipeIngredientOption]
    let onSave: (RecipeLine) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var options: [RecipeIngredientOption] = []
    @State private var searchFailed = false
    @State private var selected: RecipeIngredientOption?
    @State private var amountText: String
    @State private var timeText: String

    init(
        section: RecipeLineSection,
        line: RecipeLine?,
        search: @escaping (String) async throws -> [RecipeIngredientOption],
        onSave: @escaping (RecipeLine) -> Void
    ) {
        self.section = section
        self.line = line
        self.search = search
        self.onSave = onSave
        _amountText = State(initialValue: RecipeNumberInput.text(line?.amount))
        _timeText = State(initialValue: RecipeNumberInput.text(line?.timeMin))
    }

    private var amount: Double? { RecipeNumberInput.parse(amountText) }
    private var time: Double? { RecipeNumberInput.parse(timeText) }

    /// A new line needs a library ingredient. A section that needs an amount needs a number.
    private var canSave: Bool {
        if line == nil, selected == nil { return false }
        if section.requiresAmount, amount == nil { return false }
        if !amountText.isEmpty, amount == nil { return false }
        if !timeText.isEmpty, time == nil { return false }
        return true
    }

    var body: some View {
        NavigationStack {
            Form {
                if let line {
                    Section {
                        Text(RecipeEditorText.lineName(line))
                            .font(.headline)
                    }
                } else {
                    librarySection
                }
                valuesSection
            }
            .navigationTitle(RecipeEditorText.text(line == nil ? "add_line" : "edit_line"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(RecipeEditorText.catalog("recipe_draft.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(RecipeEditorText.text("done")) { save() }
                        .disabled(!canSave)
                        .accessibilityIdentifier("recipe_line_editor.done")
                }
            }
            .task(id: query) { await runSearch() }
        }
        .accessibilityIdentifier("recipe_line_editor.\(section.rawValue)")
    }

    private var librarySection: some View {
        Section {
            TextField(
                RecipeEditorText.text("library_search"),
                text: $query,
                prompt: Text(RecipeEditorText.text("library_search"))
            )
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .accessibilityIdentifier("recipe_line_editor.search")
            if searchFailed {
                Text(RecipeEditorText.text("library_error"))
                    .foregroundStyle(DemlemeColor.label2)
            } else if options.isEmpty {
                Text(RecipeEditorText.text("library_empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(options) { option in
                Button {
                    selected = option
                } label: {
                    HStack {
                        Text(option.name)
                            .foregroundStyle(DemlemeColor.label)
                        Spacer(minLength: DemlemeMetric.space2)
                        if selected?.id == option.id {
                            Image(systemName: "checkmark")
                                .foregroundStyle(DemlemeColor.tint)
                                .accessibilityLabel(RecipeEditorText.text("selected"))
                        }
                    }
                }
                .accessibilityAddTraits(selected?.id == option.id ? .isSelected : [])
                .accessibilityIdentifier("recipe_line_editor.option.\(option.id)")
            }
        } header: {
            Text(RecipeEditorText.text("library"))
        }
    }

    private var valuesSection: some View {
        Section {
            TextField(RecipeEditorText.amountLabel(section), text: $amountText)
                .keyboardType(.decimalPad)
                .accessibilityLabel(RecipeEditorText.amountLabel(section))
                .accessibilityIdentifier("recipe_line_editor.amount")
            if section.hasTime {
                TextField(RecipeEditorText.catalog("recipe_reader.time_minutes"), text: $timeText)
                    .keyboardType(.decimalPad)
                    .accessibilityLabel(RecipeEditorText.catalog("recipe_reader.time_minutes"))
                    .accessibilityIdentifier("recipe_line_editor.time")
            }
        }
    }

    /// Waits a short time after the last key, then reads the library.
    private func runSearch() async {
        do {
            try await Task.sleep(for: .milliseconds(300))
            options = try await search(query)
            searchFailed = false
        } catch is CancellationError {
            return
        } catch {
            searchFailed = true
        }
    }

    private func save() {
        if var changed = line {
            changed.amount = amount
            changed.timeMin = section.hasTime ? time : changed.timeMin
            onSave(changed)
        } else if let selected {
            onSave(
                RecipeLine.new(
                    name: selected.name,
                    ingredientID: selected.id,
                    amount: amount,
                    timeMin: section.hasTime ? time : nil
                )
            )
        }
        dismiss()
    }
}
