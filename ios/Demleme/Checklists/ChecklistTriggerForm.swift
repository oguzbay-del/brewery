import SwiftUI

/// One rule that opens tasks: a time, or an event.
struct ChecklistTriggerForm: View {
    @Environment(\.dismiss) private var dismiss
    @State private var store: ChecklistTriggerStore

    @MainActor
    init(service: any ChecklistTemplateService, templateID: String, trigger: ChecklistTrigger?) {
        _store = State(
            initialValue: ChecklistTriggerStore(service: service, templateID: templateID, trigger: trigger)
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                PurchasingFailureSection(failure: store.failure)
                Section {
                    TextField(ChecklistText.text("name"), text: $store.draft.name)
                    Picker(ChecklistText.text("trigger_type"), selection: $store.draft.kind) {
                        Text(ChecklistText.text("trigger_schedule")).tag("schedule")
                        Text(ChecklistText.text("trigger_event")).tag("event")
                    }
                    .disabled(store.trigger != nil)
                    if store.draft.kind == "event" {
                        event
                    } else {
                        schedule
                    }
                    Toggle(ChecklistText.text("active"), isOn: $store.draft.active)
                }
            }
            .navigationTitle(ChecklistText.text("triggers"))
            .toolbar {
                PurchasingFormToolbar(canSave: store.canSave, cancel: { dismiss() }, save: save)
            }
        }
        .newRetryDraft("checklisttrigger_create")
    }

    private var event: some View {
        Picker(ChecklistText.text("event"), selection: $store.draft.eventType) {
            ForEach(ChecklistEventType.all, id: \.self) { code in
                Text(ChecklistText.code("event", code)).tag(code)
            }
        }
    }

    @ViewBuilder
    private var schedule: some View {
        DatePicker(ChecklistText.text("starts_at"), selection: $store.draft.startsAt)
        Picker(ChecklistText.text("repeat"), selection: $store.draft.unit) {
            Text(ChecklistText.text("once")).tag("")
            ForEach(ChecklistRecurrence.units, id: \.self) { unit in
                Text(ChecklistText.code("unit", unit)).tag(unit)
            }
        }
        if !store.draft.unit.isEmpty {
            LabeledContent(ChecklistText.text("interval")) {
                TextField(ChecklistText.text("interval"), text: $store.draft.interval)
                    .multilineTextAlignment(.trailing)
                    .keyboardType(.numberPad)
            }
        }
    }

    private func save() {
        Task {
            if await store.save() { dismiss() }
        }
    }
}
