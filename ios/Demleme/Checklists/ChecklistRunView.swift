import PhotosUI
import SwiftUI

/// The steps of one checklist. A finished checklist is read only.
struct ChecklistRunView: View {
    @State private var store: ChecklistRunStore
    @State private var confirmsAbandon = false
    let canFill: Bool

    @MainActor
    init(service: any ChecklistFillService, runID: String, canFill: Bool) {
        _store = State(initialValue: ChecklistRunStore(service: service, runID: runID))
        self.canFill = canFill
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { run in
            Form {
                PurchasingFailureSection(failure: store.failure)
                header(run)
                ForEach(run.steps) { step in
                    ChecklistRunStepSection(store: store, step: step, isEditable: canFill && run.isOpen)
                }
                if canFill && run.isOpen {
                    actions
                }
            }
            .navigationTitle(run.templateName)
        }
        .task { await store.load() }
        .confirmationDialog(ChecklistText.text("abandon"), isPresented: $confirmsAbandon) {
            Button(ChecklistText.text("abandon"), role: .destructive) {
                Task { await store.abandon() }
            }
        }
    }

    private func header(_ run: ChecklistRun) -> some View {
        Section {
            LabeledContent(ChecklistText.text("status"), value: ChecklistText.code("status", run.status))
            if let subject = run.subject {
                LabeledContent(ChecklistText.text("subject"), value: subject)
            }
            if let title = run.instructionTitle {
                let version = run.instructionVersionNo.map { " (\($0))" } ?? ""
                LabeledContent(ChecklistText.text("instruction"), value: title + version)
            }
        }
    }

    private var actions: some View {
        Section {
            Button(ChecklistText.text("save")) { Task { await store.save() } }
                .disabled(!store.hasChanges || !store.isReadable || store.isSaving)
                .accessibilityIdentifier("e89.save")
            Button(ChecklistText.text("complete")) { Task { await store.complete() } }
                .disabled(!store.isReadable || store.isSaving)
                .accessibilityIdentifier("e89.complete")
            Button(ChecklistText.text("abandon"), role: .destructive) { confirmsAbandon = true }
                .disabled(store.isSaving)
                .accessibilityIdentifier("e89.abandon")
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}

private struct ChecklistRunStepSection: View {
    let store: ChecklistRunStore
    let step: ChecklistRunStep
    let isEditable: Bool
    @State private var photo: PhotosPickerItem?

    var body: some View {
        Section {
            Text(step.prompt)
            input
                .disabled(!isEditable || store.isSaving)
            if step.kind == "number" && DailyInput.isUnreadableAmount(store.draft(step).text) {
                Text(DailyInput.invalidMessage(ChecklistText.text("kind_number")))
            }
            if let note = store.photoNote, note.stepID == step.id {
                Label(note.message, systemImage: "exclamationmark.triangle")
                    .accessibilityIdentifier("e89.photo_note")
            }
            if step.deviationSuggested {
                Label(ChecklistText.text("deviation"), systemImage: "exclamationmark.triangle")
            }
        } footer: {
            Text(hint)
        }
    }

    private var hint: String {
        let need = step.required ? ChecklistText.text("required") : ""
        let lower = step.minValue.map { "\(ChecklistText.text("min_value")): \(PurchasingFormat.number($0))" }
        let upper = step.maxValue.map { "\(ChecklistText.text("max_value")): \(PurchasingFormat.number($0))" }
        return [need.nonEmpty, lower, upper].compactMap { $0 }.joined(separator: " · ")
    }

    @ViewBuilder
    private var input: some View {
        switch step.kind {
        case "checkbox":
            Toggle(ChecklistText.text("done"), isOn: checked)
        case "number":
            TextField(ChecklistText.text("kind_number"), text: typed)
                .keyboardType(.numbersAndPunctuation)
        case "choice":
            Picker(ChecklistText.text("kind_choice"), selection: typed) {
                Text(ChecklistText.text("choose")).tag("")
                ForEach(step.options, id: \.self) { option in
                    Text(option).tag(option)
                }
            }
        case "photo":
            photoInput
        default:
            TextField(ChecklistText.text("signature_name"), text: typed)
        }
    }

    @ViewBuilder
    private var photoInput: some View {
        if store.draft(step).attachmentID != nil {
            Label(ChecklistText.text("photo_added"), systemImage: "checkmark.circle")
        }
        if isEditable {
            PhotosPicker(ChecklistText.text("add_photo"), selection: $photo, matching: .images)
                .onChange(of: photo) { _, item in
                    if let item { Task { await upload(item) } }
                }
        }
    }

    private var checked: Binding<Bool> {
        Binding {
            store.draft(step).checked
        } set: {
            var draft = store.draft(step)
            draft.checked = $0
            store.set(draft, for: step)
        }
    }

    private var typed: Binding<String> {
        Binding {
            store.draft(step).text
        } set: {
            var draft = store.draft(step)
            draft.text = $0
            store.set(draft, for: step)
        }
    }

    /// The server takes JPEG; a library photo can have another format.
    private func upload(_ item: PhotosPickerItem) async {
        let data = try? await item.loadTransferable(type: Data.self)
        let jpeg = data.flatMap { UIImage(data: $0)?.jpegData(compressionQuality: 0.8) }
        await store.addPhoto(jpeg, to: step)
        // So that the same photo can be picked again.
        photo = nil
    }
}
