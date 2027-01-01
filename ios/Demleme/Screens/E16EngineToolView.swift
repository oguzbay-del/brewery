import SwiftUI

/// The form and the answer of one tool. The iPad and the iPhone show the same view.
/// The client does no calculation.
struct E16EngineToolView: View {
    @State private var store: E16EngineStore
    @State private var draft: E16Draft
    @State private var problems: [String: E16InputProblem] = [:]
    @State private var lastRequest: E16Request?

    init(tool: E16EngineTool, service: any E16EngineService) {
        _store = State(initialValue: E16EngineStore(service: service))
        _draft = State(initialValue: E16Draft(tool: tool))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                ForEach(draft.tool.fields, id: \.name) { field in
                    input(field)
                }
            }
            calculateButton
            result
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: - Input

    @ViewBuilder
    private func input(_ field: E16Field) -> some View {
        switch field.kind {
        case .checkbox:
            checkbox(field)
        case .rows(let columns, _, let scalar):
            rowList(field, columns: columns, scalar: scalar)
        case .select(let options):
            picker(field, options: options, selection: choice(field.name, options: options), key: field.name)
        case .number, .decimal:
            textInput(field, text: text(field.name), key: field.name)
        }
    }

    private func text(_ name: String) -> Binding<String> {
        Binding(
            get: { draft.texts[name] ?? "" },
            set: { draft.texts[name] = $0 }
        )
    }

    private func choice(_ name: String, options: [String]) -> Binding<String> {
        Binding(
            get: { draft.choices[name] ?? options.first ?? "" },
            set: { draft.choices[name] = $0 }
        )
    }

    private func textInput(_ field: E16Field, text: Binding<String>, key: String) -> some View {
        let label = E16EngineText.label(field)
        // A temperature or a ratio can be negative; the decimal pad has no minus sign.
        let signed = field.unit == nil || field.unit == .celsius
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            TextField(label, text: text)
                .keyboardType(signed ? .numbersAndPunctuation : .decimalPad)
                .textFieldStyle(.roundedBorder)
                .frame(minHeight: DemlemeMetric.tapMin)
                .accessibilityLabel(label)
                .accessibilityIdentifier("e16.field.\(key)")
            fieldError(key)
        }
    }

    private func picker(
        _ field: E16Field,
        options: [String],
        selection: Binding<String>,
        key: String
    ) -> some View {
        let label = E16EngineText.label(field)
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            Picker(label, selection: selection) {
                ForEach(options, id: \.self) { value in
                    Text(E16EngineText.option(value, of: field)).tag(value)
                }
            }
            .pickerStyle(.menu)
            .frame(minHeight: DemlemeMetric.tapMin)
            .accessibilityLabel(label)
            .accessibilityIdentifier("e16.field.\(key)")
            fieldError(key)
        }
    }

    private func checkbox(_ field: E16Field) -> some View {
        let value = Binding(
            get: { draft.flags[field.name] ?? false },
            set: { draft.flags[field.name] = $0 }
        )
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Toggle(E16EngineText.label(field), isOn: value)
                .frame(minHeight: DemlemeMetric.tapMin)
            fieldError(field.name)
        }
    }

    @ViewBuilder
    private func fieldError(_ key: String) -> some View {
        if let message = errorMessage(key) {
            Text(message)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func errorMessage(_ key: String) -> String? {
        switch problems[key] {
        case .required?:
            return E16EngineText.catalog("required_field")
        case .notANumber?:
            return UiText.text("recipe_draft.number_invalid")
        case nil:
            guard case .invalid(let fields) = store.phase, fields.contains(key) else { return nil }
            return IPadE16Text.text("field_invalid")
        }
    }

}

// MARK: - Rows

private extension E16EngineToolView {
    func rowList(_ field: E16Field, columns: [E16Field], scalar: Bool) -> some View {
        let list = draft.rows[field.name] ?? []
        let name = E16EngineText.row(field)
        return VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            ForEach(Array(list.enumerated()), id: \.element.id) { index, row in
                VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                    Text("\(name) \(index + 1)")
                        .font(.headline)
                        .foregroundStyle(DemlemeColor.label)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(columns, id: \.name) { column in
                        let key = E16Draft.rowKey(field.name, index, column.name, scalar: scalar)
                        rowInput(column, list: field.name, row: row.id, key: key)
                    }
                    if list.count > 1 {
                        removeButton(field.name, row: row.id, title: "\(name) \(index + 1)")
                    }
                }
            }
            if list.count < E16Draft.maxRows {
                addButton(field.name, title: name)
            }
            fieldError(field.name)
        }
    }

    @ViewBuilder
    func rowInput(_ column: E16Field, list: String, row: Int, key: String) -> some View {
        if case .select(let options) = column.kind {
            let selection = Binding(
                get: { rowValue(list, row)?.choices[column.name] ?? options.first ?? "" },
                set: { value in update(list, row) { $0.choices[column.name] = value } }
            )
            picker(column, options: options, selection: selection, key: key)
        } else {
            let typed = Binding(
                get: { rowValue(list, row)?.texts[column.name] ?? "" },
                set: { value in update(list, row) { $0.texts[column.name] = value } }
            )
            textInput(column, text: typed, key: key)
        }
    }

    func rowValue(_ list: String, _ id: Int) -> E16Row? {
        draft.rows[list]?.first { $0.id == id }
    }

    func update(_ list: String, _ id: Int, change: (inout E16Row) -> Void) {
        guard let index = draft.rows[list]?.firstIndex(where: { $0.id == id }),
              var row = draft.rows[list]?[index]
        else { return }
        change(&row)
        draft.rows[list]?[index] = row
    }

    func addButton(_ list: String, title: String) -> some View {
        let text = E16EngineText.catalog("row_action.add") ?? ""
        return Button(text) {
            rowsChanged()
            draft.addRow(list)
        }
        .frame(minHeight: DemlemeMetric.tapMin)
        .accessibilityLabel("\(text): \(title)")
    }

    func removeButton(_ list: String, row: Int, title: String) -> some View {
        let text = E16EngineText.catalog("row_action.remove") ?? ""
        return Button(text) {
            rowsChanged()
            draft.removeRow(list, id: row)
        }
        .frame(minHeight: DemlemeMetric.tapMin)
        .accessibilityLabel("\(text): \(title)")
    }

    /// The error keys have the row position, so they are no longer valid.
    func rowsChanged() {
        problems = [:]
        store.reset()
    }
}

// MARK: - Run

private extension E16EngineToolView {
    var calculateButton: some View {
        let title = UiText.text(store.phase == .loading ? "recipe_draft.calculating" : "recipe_draft.calculate")
        return Button {
            Task { await calculate() }
        } label: {
            Text(title)
                .fixedSize(horizontal: false, vertical: true)
        }
        .buttonStyle(.gristoraPrimary)
        .disabled(store.phase == .loading)
        .accessibilityLabel(title)
        .accessibilityIdentifier("e16.calculate")
    }

    func calculate() async {
        let built = draft.request()
        problems = built.problems
        guard let request = built.request else {
            store.reset()
            return
        }
        lastRequest = request
        await store.run(request)
    }

    func retry() {
        guard let lastRequest else { return }
        Task { await store.run(lastRequest) }
    }

    // MARK: - Result

    @ViewBuilder var result: some View {
        switch store.phase {
        case .idle:
            StateView(kind: .empty, title: UiText.text("how_calculated.unavailable"))
        case .loading:
            StateView(kind: .loading, title: UiText.text("how_calculated.loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: UiText.text("how_calculated.unavailable"),
                actionTitle: UiText.text("how_calculated.retry"),
                action: retry
            )
        case .result(let lines):
            answer(lines)
        case .invalid:
            StateView(kind: .error, title: UiText.text("how_calculated.error"))
        case .permission:
            StateView(kind: .permission, title: UiText.text("how_calculated.denied"))
        case .failed:
            StateView(
                kind: .error,
                title: UiText.text("how_calculated.error"),
                actionTitle: UiText.text("how_calculated.retry"),
                action: retry
            )
        }
    }

    func answer(_ lines: [E16AnswerLine]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(UiText.text("how_calculated.server_result"))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(lines) { line in
                HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                    Text(line.label)
                        .foregroundStyle(DemlemeColor.label2)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: DemlemeMetric.space2)
                    Text(line.value)
                        .monospacedDigit()
                        .foregroundStyle(DemlemeColor.label)
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("e16.result.\(line.id)")
            }
        }
    }
}
