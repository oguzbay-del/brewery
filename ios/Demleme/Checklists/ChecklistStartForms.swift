import SwiftUI

/// Starts a checklist from a template, without a task.
struct ChecklistStartForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var templateID = ""
    @State private var subject = ""
    @State private var writer = PurchasingWriter()
    let service: any ChecklistFillService
    let templates: [ChecklistTemplate]

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: writer.failure)
                Picker(ChecklistText.text("template"), selection: $templateID) {
                    Text(ChecklistText.text("choose")).tag("")
                    ForEach(templates) { template in
                        Text(template.name).tag(template.id)
                    }
                }
                TextField(ChecklistText.text("subject"), text: $subject)
            }
            .navigationTitle(ChecklistText.text("start"))
            .toolbar {
                PurchasingFormToolbar(
                    canSave: !templateID.isEmpty && !writer.isSaving,
                    cancel: { dismiss() },
                    save: save
                )
            }
        }
        .newRetryDraft("checklistrun_create")
    }

    private func save() {
        let service = service
        let id = templateID
        let about = subject
        Task {
            // The new checklist shows in the started list.
            if await writer.run({ _ = try await service.start(taskID: nil, templateID: id, subject: about) }) {
                dismiss()
            }
        }
    }
}

/// Reports an event. The server opens the tasks of its triggers.
struct ChecklistEventForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var type = "before_fill"
    @State private var subject = ""
    @State private var writer = PurchasingWriter()
    let service: any ChecklistFillService

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: writer.failure)
                Picker(ChecklistText.text("event"), selection: $type) {
                    ForEach(ChecklistEventType.all, id: \.self) { code in
                        Text(ChecklistText.code("event", code)).tag(code)
                    }
                }
                TextField(ChecklistText.text("subject"), text: $subject)
            }
            .navigationTitle(ChecklistText.text("report_event"))
            .toolbar {
                PurchasingFormToolbar(canSave: !writer.isSaving, cancel: { dismiss() }, save: save)
            }
        }
        .newRetryDraft("checklistevent_create")
    }

    private func save() {
        let service = service
        let event = type
        let about = subject
        Task {
            if await writer.run({ try await service.raiseEvent(type: event, subject: about) }) { dismiss() }
        }
    }
}
