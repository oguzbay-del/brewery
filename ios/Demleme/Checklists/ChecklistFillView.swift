import SwiftUI

private enum ChecklistFillSheet: String, Identifiable {
    case start
    case event

    var id: String { rawValue }
}

/// E89 checklists to fill (iPad and iPhone; a Business workspace only).
struct ChecklistFillView: View {
    @State private var store: ChecklistFillStore
    @State private var sheet: ChecklistFillSheet?
    @State private var openRun: String?

    @MainActor
    init(service: any ChecklistFillService, permissions: @escaping @Sendable () async -> Set<String>) {
        _store = State(initialValue: ChecklistFillStore(service: service, permissions: permissions))
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { work in
            list(work)
                .sheet(item: $sheet, onDismiss: reload) { item in
                    form(item, templates: work.templates)
                }
        }
        .navigationTitle(ChecklistText.text("title_fill"))
        .toolbar { fillToolbar }
        .navigationDestination(item: $openRun) { id in
            ChecklistRunView(service: store.service, runID: id, canFill: store.canFill)
                .onDisappear(perform: reload)
        }
        .task { await store.load() }
        .accessibilityIdentifier("e89.fill")
    }

    @ViewBuilder
    private func list(_ work: ChecklistWork) -> some View {
        if work.tasks.isEmpty && work.runs.isEmpty {
            StateView(kind: .empty, title: ChecklistText.text("empty_fill"))
        } else {
            List {
                PurchasingFailureSection(failure: store.failure)
                tasks(work.tasks)
                runs(work.runs)
            }
            .refreshable { await store.load() }
        }
    }

    @ViewBuilder
    private func tasks(_ tasks: [ChecklistTask]) -> some View {
        if !tasks.isEmpty {
            Section(ChecklistText.text("tasks")) {
                ForEach(tasks) { task in
                    Button {
                        open(task)
                    } label: {
                        taskRow(task)
                    }
                    .disabled(store.isSaving || (task.runId == nil && !store.canFill))
                    .swipeActions {
                        if store.canManage && task.runId == nil {
                            Button(ChecklistText.text("cancel_task"), role: .destructive) { cancel(task) }
                        }
                    }
                }
            }
        }
    }

    private func taskRow(_ task: ChecklistTask) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text([task.templateName, task.subject].compactMap { $0 }.joined(separator: " · "))
            Text(due(task))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    private func due(_ task: ChecklistTask) -> String {
        let time = ChecklistDate.shown(task.dueAt)
        return task.overdue ? "\(ChecklistText.text("overdue")) · \(time)" : time
    }

    @ViewBuilder
    private func runs(_ runs: [ChecklistRun]) -> some View {
        if !runs.isEmpty {
            Section(ChecklistText.text("started")) {
                ForEach(runs) { run in
                    Button([run.templateName, run.subject].compactMap { $0 }.joined(separator: " · ")) {
                        openRun = run.id
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func form(_ item: ChecklistFillSheet, templates: [ChecklistTemplate]) -> some View {
        switch item {
        case .start:
            ChecklistStartForm(service: store.service, templates: templates)
        case .event:
            ChecklistEventForm(service: store.service)
        }
    }

    @ToolbarContentBuilder
    private var fillToolbar: some ToolbarContent {
        if store.canFill {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button(ChecklistText.text("start")) { sheet = .start }
                    Button(ChecklistText.text("report_event")) { sheet = .event }
                } label: {
                    Label(ChecklistText.text("start"), systemImage: "plus")
                }
                .accessibilityIdentifier("e89.new")
            }
        }
    }

    private func open(_ task: ChecklistTask) {
        Task { openRun = await store.open(task) }
    }

    private func cancel(_ task: ChecklistTask) {
        Task { await store.cancel(task) }
    }

    private func reload() {
        Task { await store.load() }
    }
}
