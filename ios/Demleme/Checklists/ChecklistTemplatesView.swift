import SwiftUI

/// E88 checklist templates (iPad; a Business workspace only). The server checks each request.
struct ChecklistTemplatesView: View {
    @State private var store: ChecklistTemplateListStore
    @State private var showsForm = false

    @MainActor
    init(service: any ChecklistTemplateService, permissions: @escaping @Sendable () async -> Set<String>) {
        _store = State(initialValue: ChecklistTemplateListStore(service: service, permissions: permissions))
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { templates in
            list(templates)
        }
        .navigationTitle(ChecklistText.text("title_templates"))
        .searchable(text: $store.search, prompt: ChecklistText.text("search"))
        .toolbar {
            if store.canEdit {
                Button {
                    showsForm = true
                } label: {
                    Label(ChecklistText.text("new_template"), systemImage: "plus")
                }
                .accessibilityIdentifier("e88.new")
            }
        }
        .task(id: store.search) { await store.load() }
        .sheet(isPresented: $showsForm, onDismiss: reload) {
            NavigationStack {
                ChecklistTemplateEditorView(service: store.service, templateID: nil, canEdit: true)
            }
        }
        .accessibilityIdentifier("e88.templates")
    }

    @ViewBuilder
    private func list(_ templates: [ChecklistTemplate]) -> some View {
        if templates.isEmpty {
            StateView(kind: .empty, title: ChecklistText.text("empty_templates"))
        } else {
            List(templates) { template in
                NavigationLink {
                    ChecklistTemplateEditorView(service: store.service, templateID: template.id, canEdit: store.canEdit)
                } label: {
                    row(template)
                }
            }
            .refreshable { await store.load() }
        }
    }

    private func row(_ template: ChecklistTemplate) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text("\(template.code) · \(template.name)")
            if !template.active {
                Text(ChecklistText.text("inactive"))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}
