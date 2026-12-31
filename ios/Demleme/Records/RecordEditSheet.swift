import SwiftUI

/// The record that an edit sheet changes.
struct RecordEditTarget: Identifiable, Equatable, Sendable {
    let id: String
    let version: Int
    let name: String
    let fields: [RecordField]
    /// What a deletion does. `nil` shows no delete action.
    let deleteMessage: String?
}

/// Changes or deletes one record. The user confirms the deletion.
struct RecordEditSheet: View {
    let target: RecordEditTarget
    let editor: RecordEditor
    /// Runs after a saved change, and after a version conflict: the caller reads the record again,
    /// so that the next form has the new version.
    var onChanged: () -> Void = {}
    /// Runs after a deletion.
    var onDeleted: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @State private var draft: RecordDraft
    @State private var writer = RecordWriter()
    @State private var failureMessage: String?

    init(
        target: RecordEditTarget,
        editor: RecordEditor,
        onChanged: @escaping () -> Void = {},
        onDeleted: @escaping () -> Void = {}
    ) {
        self.target = target
        self.editor = editor
        self.onChanged = onChanged
        self.onDeleted = onDeleted
        _draft = State(initialValue: RecordDraft(target.fields))
    }

    var body: some View {
        NavigationStack {
            Form {
                if let failureMessage {
                    Callout(tone: .error, title: failureMessage)
                        .accessibilityIdentifier("record.error")
                }
                Section {
                    ForEach($draft.fields) { $field in
                        RecordFieldRow(field: $field)
                    }
                }
                if let message = target.deleteMessage {
                    Section {
                        RecordDeleteButton(name: target.name, message: message) {
                            Task { await delete() }
                        }
                    }
                }
            }
            .disabled(writer.isSaving)
            .navigationTitle(target.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(RecordText.text("record.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(RecordText.text("record.save")) {
                        Task { await save() }
                    }
                    .disabled(writer.isSaving || !draft.canSave)
                    .accessibilityIdentifier("record.save")
                }
            }
        }
        .accessibilityIdentifier("record.edit")
    }

    private func save() async {
        guard let changes = draft.changes, !changes.isEmpty else { return }
        let editor = editor
        let target = target
        failureMessage = nil
        guard await writer.run({ try await editor.update(target.id, target.version, changes) }) else {
            failureMessage = writer.failure.map { RecordFailureText.saving($0) }
            if writer.failure?.status == 412 { onChanged() }
            return
        }
        onChanged()
        dismiss()
    }

    private func delete() async {
        let editor = editor
        let target = target
        failureMessage = nil
        guard await writer.run({ try await editor.delete(target.id, target.version) }) else {
            failureMessage = writer.failure.map { RecordFailureText.deleting($0) }
            if writer.failure?.status == 412 { onChanged() }
            return
        }
        dismiss()
        onDeleted()
    }
}

/// The delete action of one record, with its confirmation.
struct RecordDeleteButton: View {
    let name: String
    let message: String
    let delete: () -> Void

    @State private var confirms = false

    var body: some View {
        Button(role: .destructive) {
            confirms = true
        } label: {
            Label(RecordText.text("record.delete"), systemImage: "trash")
        }
        .accessibilityIdentifier("record.delete")
        .confirmationDialog(
            RecordText.text("record.delete_title", ["name": name]),
            isPresented: $confirms,
            titleVisibility: .visible
        ) {
            Button(RecordText.text("record.delete"), role: .destructive, action: delete)
        } message: {
            Text(message)
        }
    }
}

/// One input row of a record form.
struct RecordFieldRow: View {
    @Binding var field: RecordField

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            input
                .accessibilityIdentifier("record.field.\(field.id)")
            if field.value == nil {
                Text(UiText.text("equipment.field_invalid"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.red)
            }
        }
    }

    @ViewBuilder
    private var input: some View {
        switch field.kind {
        case .text:
            LabeledContent(field.label) {
                TextField(field.label, text: $field.text, axis: .vertical)
                    .multilineTextAlignment(.trailing)
            }
        case .number:
            LabeledContent(field.label) {
                TextField(field.label, text: $field.text)
                    .multilineTextAlignment(.trailing)
                    .keyboardType(.numbersAndPunctuation)
                    .autocorrectionDisabled()
            }
        case let .choice(choices):
            Picker(field.label, selection: $field.text) {
                ForEach(choices) { choice in
                    Text(choice.title).tag(choice.id)
                }
            }
        case .flag:
            Toggle(field.label, isOn: $field.isOn)
        }
    }
}
