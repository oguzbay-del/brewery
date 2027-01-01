import SwiftUI

/// iPad tools screen. The client sends the input and shows the server answer.
/// The client does no calculation. Navigation and the screen title belong to #849.
struct IPadE16ToolsView: View {
    @State private var store: IPadE16ToolsStore
    @State private var draft = IPadToolDraft()
    @State private var lastRequest: IPadToolRequest?
    @State private var invalidNumber = false
    /// The selected tool with a generic form. Nil shows the tool of `draft`.
    @State private var engineTool: E16EngineTool?
    private let engine: (any E16EngineService)?

    /// The live service runs both kinds of tools.
    init(service: any IPadE16ToolsService) {
        engine = service as? any E16EngineService
        _store = State(initialValue: IPadE16ToolsStore(service: service))
    }

    init(api: APIClient) {
        self.init(service: LiveIPadE16ToolsService(api: api))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                toolPicker
                if let engineTool, let engine {
                    E16EngineToolView(tool: engineTool, service: engine)
                        .id(engineTool)
                } else {
                    basicTool
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(DemlemeColor.bg)
    }

    // MARK: - Tool

    private var toolPicker: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(UiText.text("equipment.method"))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            Picker(UiText.text("equipment.method"), selection: selection) {
                ForEach(IPadToolKind.allCases) { kind in
                    Text(IPadE16Text.text("tool.\(kind.rawValue)")).tag(Selection.basic(kind))
                }
                if engine != nil {
                    ForEach(E16EngineGroup.allCases) { group in
                        Section(E16EngineText.group(group)) {
                            ForEach(group.tools) { tool in
                                Text(E16EngineText.tool(tool)).tag(Selection.engine(tool))
                            }
                        }
                    }
                }
            }
            .pickerStyle(.menu)
            .accessibilityLabel(UiText.text("equipment.method"))
        }
    }

    // MARK: - Input

    private var inputs: some View {
        let definition = draft.tool.definition
        return VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            ForEach(definition.fields, id: \.name) { field in
                numberField(field)
            }
            ForEach(definition.choices, id: \.name) { choice in
                choicePicker(choice)
            }
            ForEach(definition.flags, id: \.self) { flag in
                flagToggle(flag)
            }
        }
    }

    private func numberField(_ field: IPadToolField) -> some View {
        let label = Self.label(field)
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            TextField(label, text: textBinding(field.input))
                .keyboardType(.decimalPad)
                .textFieldStyle(.roundedBorder)
                .frame(minHeight: DemlemeMetric.tapMin)
                .accessibilityLabel(label)
            fieldError(field.name)
        }
    }

    private func textBinding(_ input: IPadToolInput) -> Binding<String> {
        Binding(
            get: { draft.texts[input] ?? "" },
            set: { draft.texts[input] = $0 }
        )
    }

    private func choicePicker(_ choice: IPadToolChoice) -> some View {
        let label = IPadE16Text.text("field.\(choice.name)")
        let selection = Binding(
            get: { draft.choices[choice.name] ?? choice.initial },
            set: { draft.choices[choice.name] = $0 }
        )
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            Picker(label, selection: selection) {
                ForEach(choice.options, id: \.self) { code in
                    Text(Self.optionLabel(code)).tag(code)
                }
            }
            .pickerStyle(.menu)
            .frame(minHeight: DemlemeMetric.tapMin)
            .accessibilityLabel(label)
            fieldError(choice.name)
        }
    }

    private func flagToggle(_ name: String) -> some View {
        let value = Binding(
            get: { draft.flags[name] ?? false },
            set: { draft.flags[name] = $0 }
        )
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Toggle(IPadE16Text.text("field.\(name)"), isOn: value)
                .frame(minHeight: DemlemeMetric.tapMin)
            fieldError(name)
        }
    }

    @ViewBuilder
    private func fieldError(_ name: String) -> some View {
        if case .invalid(let fields) = store.phase, fields.contains(name) {
            Text(IPadE16Text.text("field_invalid"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private static func label(_ field: IPadToolField) -> String {
        var text = IPadE16Text.text("field.\(field.name)")
        if let unitCode = field.unitCode {
            text += " (\(UiText.unitSymbol(unitCode)))"
        }
        return field.isOptional ? "\(text), \(IPadE16Text.text("optional"))" : text
    }

    /// The gravity units are catalog unit symbols. The other options have screen text.
    private static func optionLabel(_ code: String) -> String {
        IPadE16Text.known("option.\(code)") ?? UiText.unitSymbol(code)
    }

    // MARK: - Run

    private var calculateButton: some View {
        Button {
            Task { await calculate() }
        } label: {
            Text(UiText.text(store.phase == .loading ? "recipe_draft.calculating" : "recipe_draft.calculate"))
                .fixedSize(horizontal: false, vertical: true)
        }
        .buttonStyle(.gristoraPrimary)
        .disabled(store.phase == .loading)
        .accessibilityLabel(
            UiText.text(store.phase == .loading ? "recipe_draft.calculating" : "recipe_draft.calculate")
        )
    }

    private func calculate() async {
        guard let request = draft.request() else {
            invalidNumber = true
            return
        }
        invalidNumber = false
        lastRequest = request
        await store.run(request)
    }

    private func retry() {
        guard let lastRequest else { return }
        Task { await store.run(lastRequest) }
    }

    // MARK: - Result

    @ViewBuilder private var result: some View {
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
        case .result(let value):
            resultView(value)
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

    private func resultView(_ result: IPadToolResult) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(UiText.text("how_calculated.server_result"))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            if let primary = result.primary {
                SummaryCard(title: primary.label, value: primary.value, unit: primary.unit ?? "")
            }
            ForEach(Array(result.rows.enumerated()), id: \.offset) { _, row in
                HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                    Text(row.label)
                        .foregroundStyle(DemlemeColor.label2)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: DemlemeMetric.space2)
                    Text(Self.value(row))
                        .monospacedDigit()
                        .foregroundStyle(DemlemeColor.label)
                }
                .accessibilityElement(children: .combine)
            }
        }
    }

    private static func value(_ row: IPadToolValue) -> String {
        guard let unit = row.unit else { return row.value }
        return "\(row.value) \(unit)"
    }
}

// MARK: - Selection

private extension IPadE16ToolsView {
    @ViewBuilder var basicTool: some View {
        inputs
        if invalidNumber {
            Text(UiText.text("recipe_draft.number_invalid"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
        }
        calculateButton
        result
    }

    enum Selection: Hashable {
        case basic(IPadToolKind)
        case engine(E16EngineTool)
    }

    var selection: Binding<Selection> {
        Binding(
            get: { engineTool.map { Selection.engine($0) } ?? .basic(draft.tool) },
            set: { selected in
                switch selected {
                case .basic(let kind):
                    engineTool = nil
                    draft.tool = kind
                case .engine(let tool):
                    engineTool = tool
                }
                invalidNumber = false
                store.reset()
            }
        )
    }
}

/// The typed input. The view keeps it as form state.
struct IPadToolDraft: Equatable, Sendable {
    var tool: IPadToolKind = .refractometerUnfermented
    var texts: [IPadToolInput: String] = [:]
    var choices: [String: String] = [:]
    var flags: [String: Bool] = [:]

    /// Builds the request. Returns nil when a required number is not readable.
    /// This parses the typed text. It does not calculate a result.
    func request() -> IPadToolRequest? {
        var numbers: [IPadToolInput: Double] = [:]
        for field in tool.definition.fields {
            let typed = (texts[field.input] ?? "").trimmingCharacters(in: .whitespaces)
            if typed.isEmpty, field.isOptional { continue }
            guard let number = Self.number(typed, unit: field.unitCode) else { return nil }
            numbers[field.input] = number
        }
        return IPadToolRequest(tool: tool, numbers: numbers, choices: choices, flags: flags)
    }

    /// Reads the typed text as a number. It accepts a comma as the decimal mark. A volume or a
    /// mass refuses a grouped number; gravity, temperature and ratios accept each decimal mark.
    private static func number(_ text: String, unit: String?) -> Double? {
        unit == "l" || unit == "kg" ? DailyInput.amount(text) : DailyInput.number(text)
    }
}
