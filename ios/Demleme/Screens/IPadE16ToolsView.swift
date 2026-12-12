import SwiftUI

/// iPad tools screen. The client sends the input and shows the server answer.
/// The client does no calculation. Navigation and the screen title belong to #849.
struct IPadE16ToolsView: View {
    @State private var store: IPadE16ToolsStore
    @State private var draft = IPadToolDraft()
    @State private var lastRequest: IPadToolRequest?
    @State private var invalidNumber = false

    init(service: any IPadE16ToolsService) {
        _store = State(initialValue: IPadE16ToolsStore(service: service))
    }

    init(api: APIClient) {
        self.init(service: LiveIPadE16ToolsService(api: api))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                toolPicker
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
            Picker(UiText.text("equipment.method"), selection: $draft.tool) {
                ForEach(IPadToolKind.allCases) { kind in
                    Text(UiText.text(kind.titleKey)).tag(kind)
                }
            }
            .pickerStyle(.menu)
            .accessibilityLabel(UiText.text("equipment.method"))
            .onChange(of: draft.tool) { _, _ in
                invalidNumber = false
                store.reset()
            }
        }
    }

    // MARK: - Input

    @ViewBuilder private var inputs: some View {
        switch draft.tool {
        case .refractometerUnfermented:
            numberField("fermentation.value_label", unitCode: "brix", text: $draft.reading)
        case .refractometerFermenting:
            numberField("fermentation.value_label", unitCode: "brix", text: $draft.reading)
            numberField("how_calculated.result_og", unitCode: "sg", text: $draft.og)
        case .carbonation:
            numberField("equipment.batch_volume", unitCode: "l", text: $draft.volume)
            numberField("recipe_draft.target_co2", unitCode: "vol", text: $draft.co2)
            numberField("mash_profiles.temperature", unitCode: "c", text: $draft.temperature)
        case .dilution:
            numberField("equipment.batch_volume", unitCode: "l", text: $draft.volume)
            numberField("how_calculated.result_og", unitCode: "sg", text: $draft.gravity)
            numberField("stock_receiving.quantity", unitCode: "l", text: $draft.addedVolume)
        case .gravityConvert:
            numberField("fermentation.value_label", unitCode: nil, text: $draft.reading)
            unitPickers
        }
    }

    private func numberField(
        _ key: String,
        unitCode: String?,
        text: Binding<String>
    ) -> some View {
        let label = Self.label(key, unitCode: unitCode)
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            TextField(label, text: text)
                .keyboardType(.decimalPad)
                .textFieldStyle(.roundedBorder)
                .accessibilityLabel(label)
        }
    }

    private var unitPickers: some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            unitPicker("water_profiles.source", selection: $draft.fromUnit)
            unitPicker("water_profiles.target", selection: $draft.toUnit)
        }
    }

    private func unitPicker(_ key: String, selection: Binding<String>) -> some View {
        let label = UiText.text(key)
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            Picker(label, selection: selection) {
                ForEach(Self.unitCodes, id: \.self) { code in
                    Text(UiText.unitSymbol(code)).tag(code)
                }
            }
            .pickerStyle(.menu)
            .accessibilityLabel(label)
        }
    }

    /// The unit codes of the gravity converter. They are server values, not catalog keys.
    private static let unitCodes = ["sg", "plato", "brix"]

    private static func label(_ key: String, unitCode: String?) -> String {
        let text = UiText.text(key)
        guard let unitCode else { return text }
        return "\(text) (\(UiText.unitSymbol(unitCode)))"
    }

    // MARK: - Run

    private var calculateButton: some View {
        Button {
            Task { await calculate() }
        } label: {
            Text(UiText.text(store.phase == .loading ? "recipe_draft.calculating" : "recipe_draft.calculate"))
                .fixedSize(horizontal: false, vertical: true)
        }
        .buttonStyle(.borderedProminent)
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

/// The typed input. The view keeps it as form state.
struct IPadToolDraft: Equatable, Sendable {
    var tool: IPadToolKind = .refractometerUnfermented
    var reading = ""
    var og = ""
    var volume = ""
    var co2 = ""
    var temperature = ""
    var gravity = ""
    var addedVolume = ""
    var fromUnit = "sg"
    var toUnit = "plato"

    /// Builds the request. Returns nil when a required number is not readable.
    /// This parses the typed text. It does not calculate a result.
    func request() -> IPadToolRequest? {
        switch tool {
        case .refractometerUnfermented:
            guard let reading = Self.number(reading) else { return nil }
            return IPadToolRequest(tool: tool, numbers: [.reading: reading])
        case .refractometerFermenting:
            guard let reading = Self.number(reading), let og = Self.number(og) else { return nil }
            return IPadToolRequest(tool: tool, numbers: [.reading: reading, .og: og])
        case .carbonation:
            guard let volume = Self.number(volume),
                  let co2 = Self.number(co2),
                  let temperature = Self.number(temperature)
            else { return nil }
            return IPadToolRequest(
                tool: tool,
                numbers: [.volume: volume, .co2: co2, .temperature: temperature]
            )
        case .dilution:
            guard let volume = Self.number(volume),
                  let gravity = Self.number(gravity),
                  let addedVolume = Self.number(addedVolume)
            else { return nil }
            return IPadToolRequest(
                tool: tool,
                numbers: [.volume: volume, .gravity: gravity, .addedVolume: addedVolume]
            )
        case .gravityConvert:
            guard let reading = Self.number(reading) else { return nil }
            return IPadToolRequest(
                tool: tool,
                numbers: [.reading: reading],
                fromUnit: fromUnit,
                toUnit: toUnit
            )
        }
    }

    /// Reads the typed text as a number. It accepts a comma as the decimal mark.
    private static func number(_ text: String) -> Double? {
        let normalised = text.replacingOccurrences(of: ",", with: ".")
        return Double(normalised.trimmingCharacters(in: .whitespaces))
    }
}
