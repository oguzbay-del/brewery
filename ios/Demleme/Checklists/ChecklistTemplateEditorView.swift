import SwiftUI

private struct ChecklistTriggerSheet: Identifiable {
    let trigger: ChecklistTrigger?
    var id: String { trigger?.id ?? "new" }
}

/// The steps and the triggers of one template.
struct ChecklistTemplateEditorView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var store: ChecklistTemplateEditorStore
    @State private var sheet: ChecklistTriggerSheet?
    let canEdit: Bool

    @MainActor
    init(service: any ChecklistTemplateService, templateID: String?, canEdit: Bool) {
        _store = State(initialValue: ChecklistTemplateEditorStore(service: service, templateID: templateID))
        self.canEdit = canEdit
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { _ in
            form
        }
        .navigationTitle(ChecklistText.text(store.templateID == nil ? "new_template" : "template"))
        .toolbar {
            if canEdit {
                PurchasingFormToolbar(canSave: store.canSave, cancel: { dismiss() }, save: save)
            }
        }
        .task { await store.load() }
        .newRetryDraft("checklisttemplate_create")
        .sheet(item: $sheet, onDismiss: reloadTriggers) { item in
            if let id = store.templateID {
                ChecklistTriggerForm(service: store.service, templateID: id, trigger: item.trigger)
            }
        }
    }

    private var form: some View {
        Form {
            PurchasingFailureSection(failure: store.failure)
            Group {
                header
                steps
            }
            .disabled(!canEdit)
            if store.templateID != nil {
                triggers
            }
        }
    }

    private var header: some View {
        Section {
            TextField(ChecklistText.text("code"), text: $store.draft.code)
                .accessibilityIdentifier("e88.field.code")
            TextField(ChecklistText.text("name"), text: $store.draft.name)
                .accessibilityIdentifier("e88.field.name")
            TextField(ChecklistText.text("description"), text: $store.draft.description, axis: .vertical)
            Toggle(ChecklistText.text("active"), isOn: $store.draft.active)
        }
    }

    @ViewBuilder
    private var steps: some View {
        ForEach($store.draft.steps) { $step in
            Section {
                ChecklistStepFields(step: $step)
                if canEdit {
                    stepButtons(step.id)
                }
            }
        }
        if canEdit {
            Button(ChecklistText.text("add_step")) {
                store.draft.steps.append(ChecklistStepDraft())
            }
            .disabled(store.draft.steps.count >= 200)
            .accessibilityIdentifier("e88.add_step")
        }
    }

    private func stepButtons(_ id: UUID) -> some View {
        HStack {
            Button(ChecklistText.text("move_up"), systemImage: "arrow.up") { store.move(id, by: -1) }
            Button(ChecklistText.text("move_down"), systemImage: "arrow.down") { store.move(id, by: 1) }
            Spacer()
            Button(ChecklistText.text("remove_step"), systemImage: "trash", role: .destructive) { store.remove(id) }
        }
        .labelStyle(.iconOnly)
        .buttonStyle(.borderless)
    }

    private var triggers: some View {
        Section(ChecklistText.text("triggers")) {
            if let failure = store.triggerFailure {
                Label(failure.message, systemImage: "exclamationmark.triangle")
                    .accessibilityIdentifier("e88.trigger_error")
                Button(PurchasingText.text("retry"), action: reloadTriggers)
            }
            ForEach(store.triggers) { trigger in
                Button {
                    sheet = ChecklistTriggerSheet(trigger: trigger)
                } label: {
                    LabeledContent(trigger.name, value: ChecklistText.code("trigger", trigger.triggerKind))
                }
                .disabled(!canEdit)
            }
            if canEdit {
                Button(ChecklistText.text("add_trigger")) {
                    sheet = ChecklistTriggerSheet(trigger: nil)
                }
                .accessibilityIdentifier("e88.add_trigger")
            }
        }
    }

    private func save() {
        Task {
            if await store.save() { dismiss() }
        }
    }

    private func reload() {
        Task { await store.load() }
    }

    private func reloadTriggers() {
        Task { await store.loadTriggers() }
    }
}

private struct ChecklistStepFields: View {
    @Binding var step: ChecklistStepDraft

    var body: some View {
        TextField(ChecklistText.text("prompt"), text: $step.prompt, axis: .vertical)
        Picker(ChecklistText.text("kind"), selection: $step.kind) {
            ForEach(ChecklistStepKind.all, id: \.self) { kind in
                Text(ChecklistText.code("kind", kind)).tag(kind)
            }
        }
        Toggle(ChecklistText.text("required"), isOn: $step.required)
        if step.kind == "number" {
            TextField(ChecklistText.text("min_value"), text: $step.minValue)
                .keyboardType(.numbersAndPunctuation)
            TextField(ChecklistText.text("max_value"), text: $step.maxValue)
                .keyboardType(.numbersAndPunctuation)
        }
        if step.kind == "choice" {
            TextField(ChecklistText.text("options"), text: $step.options, axis: .vertical)
                .lineLimit(2...10)
        }
    }
}
