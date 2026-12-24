import SwiftUI

private enum E28Text {
    static let title = DeliveryText(key: "e28.title", fallback: "Alert Rules")
    static let create = DeliveryText(key: "e28.action.create", fallback: "New rule")
    static let retry = DeliveryText(key: "e28.action.retry", fallback: "Try again")
    static let edit = DeliveryText(key: "e28.action.edit", fallback: "Edit")
    static let delete = DeliveryText(key: "e28.action.delete", fallback: "Delete")
    static let save = DeliveryText(key: "e28.action.save", fallback: "Save")
    static let cancel = DeliveryText(key: "e28.action.cancel", fallback: "Cancel")
    static let loading = DeliveryText(key: "e28.loading.title", fallback: "Loading alert rules")
    static let emptyTitle = DeliveryText(key: "e28.empty.title", fallback: "No alert rules")
    static let emptyMessage = DeliveryText(
        key: "e28.empty.message",
        fallback: "Create a rule to get an alert when a batch value passes a limit."
    )
    static let errorTitle = DeliveryText(key: "e28.error.title", fallback: "Could not load alert rules")
    static let errorBody = DeliveryText(
        key: "e28.error.message",
        fallback: "Check the connection and try again."
    )
    static let permissionTitle = DeliveryText(
        key: "e28.permission.title",
        fallback: "No access to alert rules"
    )
    static let permissionMessage = DeliveryText(
        key: "e28.permission.message",
        fallback: "Ask a workspace owner for access."
    )
    static let editorCreate = DeliveryText(key: "e28.editor.create.title", fallback: "New alert rule")
    static let editorEdit = DeliveryText(key: "e28.editor.edit.title", fallback: "Edit alert rule")
    static let fieldName = DeliveryText(key: "e28.field.name", fallback: "Name")
    static let fieldMeasurement = DeliveryText(key: "e28.field.measurement", fallback: "Measurement")
    static let fieldOperator = DeliveryText(key: "e28.field.operator", fallback: "Comparison")
    static let fieldValue = DeliveryText(key: "e28.field.value", fallback: "Value")
    static let fieldCooldown = DeliveryText(key: "e28.field.cooldown", fallback: "Cooldown (min)")
    static let fieldEnabled = DeliveryText(key: "e28.field.enabled", fallback: "Enabled")
}

enum E28EditorTarget: Identifiable {
    case create
    case edit(AlertRule)

    var id: String {
        switch self {
        case .create: return "create"
        case let .edit(rule): return "edit-\(rule.id)"
        }
    }

    var initialDraft: AlertRuleDraft {
        switch self {
        case .create:
            return AlertRuleDraft(
                name: "",
                measurement: AlertRuleChoices.measurements[0],
                op: AlertRuleChoices.operators[0],
                value: 0,
                enabled: true
            )
        case let .edit(rule):
            return AlertRuleDraft(rule: rule)
        }
    }

    var editorTitle: DeliveryText {
        switch self {
        case .create: return E28Text.editorCreate
        case .edit: return E28Text.editorEdit
        }
    }
}

struct IPadE28AlertRulesView: View {
    @State private var store: IPadE28AlertRulesStore
    @State private var editorTarget: E28EditorTarget?

    init(service: AlertRulesService) {
        _store = State(initialValue: IPadE28AlertRulesStore(service: service))
    }

    var body: some View {
        content
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .center)
            .background(DemlemeColor.bg)
            .navigationTitle(E28Text.title.localized())
            .accessibilityIdentifier("screen.e28")
            .task { await store.load() }
            .toolbar { toolbar }
            .sheet(item: $editorTarget) { target in
                IPadE28AlertRuleEditor(target: target) { draft in
                    await save(draft, target: target)
                }
            }
    }

    @ViewBuilder
    private var content: some View {
        if store.accessDenied {
            StateView(
                kind: .permission,
                title: E28Text.permissionTitle.localized(),
                message: E28Text.permissionMessage.localized()
            )
        } else {
            switch store.state {
            case .loading:
                StateView(kind: .loading, title: E28Text.loading.localized())
            case .empty:
                StateView(
                    kind: .empty,
                    title: E28Text.emptyTitle.localized(),
                    message: E28Text.emptyMessage.localized(),
                    actionTitle: E28Text.create.localized(),
                    action: { editorTarget = .create }
                )
            case let .failed(requestID):
                StateView(
                    kind: .error,
                    title: E28Text.errorTitle.localized(),
                    message: errorMessage(requestID),
                    actionTitle: E28Text.retry.localized(),
                    action: { Task { await store.load() } }
                )
            case let .ready(rules):
                ruleList(rules)
            }
        }
    }

    private func ruleList(_ rules: [AlertRule]) -> some View {
        ScrollView {
            LazyVStack(spacing: DemlemeMetric.space3) {
                ForEach(rules) { rule in
                    IPadE28AlertRuleRow(
                        rule: rule,
                        onEdit: { editorTarget = .edit(rule) },
                        onDelete: { Task { await store.delete(id: rule.id) } }
                    )
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .primaryAction) {
            Button {
                editorTarget = .create
            } label: {
                Label(E28Text.create.localized(), systemImage: "plus")
            }
            .disabled(store.accessDenied)
            .accessibilityIdentifier("e28.create")
        }
    }

    private func errorMessage(_ requestID: String?) -> String {
        let base = E28Text.errorBody.localized()
        guard let requestID else { return base }
        return base + "\n" + requestID
    }

    private func save(_ draft: AlertRuleDraft, target: E28EditorTarget) async -> Bool {
        switch target {
        case .create:
            return await store.create(draft)
        case let .edit(rule):
            return await store.update(id: rule.id, draft: draft)
        }
    }
}

struct IPadE28AlertRuleRow: View {
    let rule: AlertRule
    let onEdit: () -> Void
    let onDelete: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            Image(systemName: rule.enabled ? "bell.badge.fill" : "bell.slash")
                .foregroundStyle(rule.enabled ? DemlemeColor.label : DemlemeColor.label2)
                .frame(width: 28)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(rule.name)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            Spacer(minLength: DemlemeMetric.space2)
            Menu {
                Button(E28Text.edit.localized(), action: onEdit)
                Button(E28Text.delete.localized(), role: .destructive, action: onDelete)
            } label: {
                Image(systemName: "ellipsis.circle")
                    .font(.title3)
                    .accessibilityLabel(E28Text.edit.localized())
            }
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .accessibilityElement(children: .combine)
    }

    private var summary: String {
        "\(rule.measurement) \(rule.op) \(rule.value.formatted()) · \(rule.cooldownMin) min"
    }
}

struct IPadE28AlertRuleEditor: View {
    let target: E28EditorTarget
    let onSave: (AlertRuleDraft) async -> Bool

    @Environment(\.dismiss) private var dismiss
    @State private var draft: AlertRuleDraft
    @State private var isSaving = false

    init(target: E28EditorTarget, onSave: @escaping (AlertRuleDraft) async -> Bool) {
        self.target = target
        self.onSave = onSave
        _draft = State(initialValue: target.initialDraft)
    }

    var body: some View {
        NavigationStack {
            Form {
                TextField(E28Text.fieldName.localized(), text: $draft.name)
                Picker(E28Text.fieldMeasurement.localized(), selection: $draft.measurement) {
                    ForEach(measurementChoices, id: \.self) { Text($0).tag($0) }
                }
                Picker(E28Text.fieldOperator.localized(), selection: $draft.op) {
                    ForEach(operatorChoices, id: \.self) { Text($0).tag($0) }
                }
                TextField(
                    E28Text.fieldValue.localized(),
                    value: $draft.value,
                    format: .number
                )
                .keyboardType(.decimalPad)
                TextField(
                    E28Text.fieldCooldown.localized(),
                    value: $draft.cooldownMin,
                    format: .number
                )
                .keyboardType(.numberPad)
                Toggle(E28Text.fieldEnabled.localized(), isOn: $draft.enabled)
            }
            .navigationTitle(target.editorTitle.localized())
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(E28Text.cancel.localized()) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(E28Text.save.localized()) {
                        Task { @MainActor in await commit() }
                    }
                    .disabled(!canSave)
                }
            }
        }
        .newRetryDraft("alertrule_create")
    }

    private var measurementChoices: [String] {
        AlertRuleChoices.measurements.contains(draft.measurement)
            ? AlertRuleChoices.measurements
            : [draft.measurement] + AlertRuleChoices.measurements
    }

    private var operatorChoices: [String] {
        AlertRuleChoices.operators.contains(draft.op)
            ? AlertRuleChoices.operators
            : [draft.op] + AlertRuleChoices.operators
    }

    private var canSave: Bool {
        let hasName = !draft.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        return !isSaving && (1...10_080).contains(draft.cooldownMin) && hasName
    }

    @MainActor
    private func commit() async {
        isSaving = true
        let success = await onSave(draft)
        isSaving = false
        if success {
            dismiss()
        }
    }
}

#if DEBUG
#Preview("E28 · empty") {
    NavigationStack {
        IPadE28AlertRulesView(service: FixtureAlertRulesService())
    }
}

#Preview("E28 · rules") {
    NavigationStack {
        IPadE28AlertRulesView(service: FixtureAlertRulesService(rules: [
            AlertRule(
                id: "1",
                name: "Boil gravity low",
                measurement: "sg",
                op: "lt",
                value: 1.04,
                cooldownMin: 60,
                enabled: true
            ),
            AlertRule(
                id: "2",
                name: "Fermenter hot",
                measurement: "temp_c",
                op: "gt",
                value: 24,
                cooldownMin: 120,
                enabled: false
            ),
        ]))
    }
}

#Preview("E28 · failed") {
    NavigationStack {
        IPadE28AlertRulesView(service: FixtureAlertRulesService(shouldFail: true))
    }
}
#endif
