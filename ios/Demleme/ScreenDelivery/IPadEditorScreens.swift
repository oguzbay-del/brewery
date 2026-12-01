import SwiftUI

private enum FermentationProfileField {
    case name
    case temperature
    case duration
    case condition

    func value(in step: FermentationProfileStep) -> String {
        switch self {
        case .name: step.name
        case .temperature: step.temperature
        case .duration: step.duration
        case .condition: step.condition
        }
    }

    func update(_ step: inout FermentationProfileStep, value: String) {
        switch self {
        case .name: step.name = value
        case .temperature: step.temperature = value
        case .duration: step.duration = value
        case .condition: step.condition = value
        }
    }
}

/// E27 / pane-fp — Home and Business: ordered edits are saved through the generated-client owner.
struct FermentationProfileIPadScreen: View {
    let phase: ScreenDeliveryPhase<FermentationProfileScreenData>
    let onSave: (FermentationProfileDraft) -> Void
    let onRetry: (() -> Void)?

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var draft: FermentationProfileDraft?

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    List {
                        ForEach(currentDraft(data).steps) { step in
                            stepEditor(step, data: data)
                                .moveDisabled(
                                    horizontalSizeClass == .compact ||
                                    currentDraft(data).steps.count < 2
                                )
                                .accessibilityIdentifier("e27.step.\(step.id)")
                        }
                        .onMove { source, destination in
                            var next = currentDraft(data)
                            next.moveStep(from: source, to: destination)
                            draft = next
                        }
                    }
                    .environment(
                        \.editMode,
                         .constant(horizontalSizeClass == .compact ? .inactive : .active)
                    )
                    .frame(minHeight: 320)
                    if horizontalSizeClass != .compact {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                            Toggle(data.triggerTitle, isOn: gravityTrigger(data))
                                .accessibilityIdentifier("e27.gravity_trigger")
                            Toggle(data.confirmTitle, isOn: confirmation(data))
                                .accessibilityIdentifier("e27.confirm")
                        }
                        .padding(DemlemeMetric.space3)
                        .background(
                            DemlemeColor.card,
                            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd)
                        )
                        Button(data.text.saveTitle) {
                            onSave(currentDraft(data))
                        }
                        .buttonStyle(.gristoraPrimary)
                        .accessibilityIdentifier("e27.save")
                    }
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            }
            .background(DemlemeColor.bg)
            .navigationTitle(data.text.title)
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e27.accessibilityIdentifier)
    }

    private func currentDraft(_ data: FermentationProfileScreenData) -> FermentationProfileDraft {
        draft ?? data.draft
    }

    private func gravityTrigger(_ data: FermentationProfileScreenData) -> Binding<Bool> {
        Binding(
            get: { currentDraft(data).gravityTrigger },
            set: { newValue in
                var next = currentDraft(data)
                next.gravityTrigger = newValue
                draft = next
            }
        )
    }

    private func confirmation(_ data: FermentationProfileScreenData) -> Binding<Bool> {
        Binding(
            get: { currentDraft(data).requiresConfirmation },
            set: { newValue in
                var next = currentDraft(data)
                next.requiresConfirmation = newValue
                draft = next
            }
        )
    }

    private func stepEditor(
        _ step: FermentationProfileStep,
        data: FermentationProfileScreenData
    ) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            if horizontalSizeClass == .compact {
                Text(step.name).font(.headline)
                DeliveryValueList(values: [
                    ScreenDeliveryValue(label: data.temperatureTitle, value: step.temperature),
                    ScreenDeliveryValue(label: data.durationTitle, value: step.duration),
                    ScreenDeliveryValue(label: data.conditionTitle, value: step.condition),
                ])
            } else {
                TextField(data.text.subtitle, text: binding(for: step, data: data, field: .name))
                    .font(.headline)
                    .accessibilityLabel(data.text.subtitle)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: DemlemeMetric.space3) {
                        stepField(data.temperatureTitle) {
                            binding(for: step, data: data, field: .temperature)
                        }
                        stepField(data.durationTitle) {
                            binding(for: step, data: data, field: .duration)
                        }
                    }
                    VStack(spacing: DemlemeMetric.space3) {
                        stepField(data.temperatureTitle) {
                            binding(for: step, data: data, field: .temperature)
                        }
                        stepField(data.durationTitle) {
                            binding(for: step, data: data, field: .duration)
                        }
                    }
                }
                TextField(
                    data.conditionTitle,
                    text: binding(for: step, data: data, field: .condition)
                )
                .textInputAutocapitalization(.sentences)
            }
        }
        .padding(.vertical, DemlemeMetric.space1)
    }

    private func stepField(
        _ title: String,
        binding: @escaping () -> Binding<String>
    ) -> some View {
        TextField(title, text: binding())
            .monospacedDigit()
            .textFieldStyle(.roundedBorder)
            .accessibilityLabel(title)
            .frame(maxWidth: .infinity)
    }

    private func binding(
        for step: FermentationProfileStep,
        data: FermentationProfileScreenData,
        field: FermentationProfileField
    ) -> Binding<String> {
        Binding(
            get: {
                guard let updated = currentDraft(data).steps.first(where: { $0.id == step.id }) else {
                    return ""
                }
                return field.value(in: updated)
            },
            set: { newValue in
                var next = currentDraft(data)
                guard var changed = next.steps.first(where: { $0.id == step.id }) else { return }
                field.update(&changed, value: newValue)
                next.update(changed)
                draft = next
            }
        )
    }
}

/// E28 / pane-ru — Home and Business: toggles preserve the exact rule ID for the API callback.
struct AlertRulesIPadScreen: View {
    let phase: ScreenDeliveryPhase<AlertRuleScreenData>
    let onChange: (String, Bool) -> Void
    let onRetry: (() -> Void)?

    @State private var state = AlertRuleScreenState(rules: [])
    @State private var selectedID: String?
    @State private var initialized = false

    init(
        phase: ScreenDeliveryPhase<AlertRuleScreenData>,
        onChange: @escaping (String, Bool) -> Void,
        onRetry: (() -> Void)? = nil
    ) {
        self.phase = phase
        self.onChange = onChange
        self.onRetry = onRetry
        if case let .ready(data) = phase {
            _state = State(initialValue: AlertRuleScreenState(rules: data.rules))
        }
    }

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            NavigationSplitView {
                List(data.rules, selection: $selectedID) { rule in
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(rule.title).font(.headline)
                            Text(rule.detail)
                                .font(.footnote)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                        Spacer(minLength: 0)
                        Toggle(
                            rule.title,
                            isOn: Binding(
                                get: { state.isEnabled(rule.id) },
                                set: {
                                    state.setEnabled($0, ruleID: rule.id)
                                    onChange(rule.id, $0)
                                }
                            )
                        )
                        .labelsHidden()
                        .fixedSize()
                        .accessibilityIdentifier("e28.toggle.\(rule.id)")
                    }
                    .accessibilityIdentifier("e28.rule.\(rule.id)")
                }
                .navigationTitle(data.text.title)
            } detail: {
                ScrollView {
                    if let rule = data.rules.first(where: { $0.id == selectedID }) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                            Text(rule.title).font(.title2.bold())
                            ruleValues(data.ifTitle, values: rule.ifValues)
                            ruleValues(data.thenTitle, values: rule.thenValues)
                        }
                        .padding(DemlemeMetric.space4)
                        .accessibilityIdentifier("e28.detail")
                    } else {
                        ContentUnavailableView(data.text.subtitle, systemImage: "bell.badge")
                            .accessibilityIdentifier("e28.detail.empty")
                    }
                }
            }
            .task {
                guard !initialized else { return }
                state = AlertRuleScreenState(rules: data.rules)
                initialized = true
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e28.accessibilityIdentifier)
    }

    private func ruleValues(_ title: String, values: [ScreenDeliveryValue]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(title).font(.headline)
            DeliveryValueList(values: values)
        }
    }
}

/// E29 / pane-eqw — iPad form-sheet and iPhone compact flow. It stores only entered values.
struct EquipmentWizardIPadScreen: View {
    let phase: ScreenDeliveryPhase<EquipmentWizardScreenData>
    let onFinish: (EquipmentWizardDraft) -> Void
    let onRetry: (() -> Void)?

    @State private var step = 0
    @State private var draft = EquipmentWizardDraft.empty

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            VStack(spacing: DemlemeMetric.space4) {
                ProgressView(
                    value: Double(step + 1),
                    total: Double(max(data.stepTitles.count, 1))
                )
                .tint(DemlemeColor.tint)
                ScrollView {
                    VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                        Text(data.stepTitles[safe: step] ?? data.text.title)
                            .font(.title2.bold())
                        stepContent(data)
                    }
                    .padding(DemlemeMetric.space4)
                    .frame(maxWidth: DemlemeMetric.formMax, alignment: .leading)
                }
                HStack(spacing: DemlemeMetric.space3) {
                    if step > 0 {
                        Button(data.backTitle) { step -= 1 }
                            .buttonStyle(.gristoraSecondary)
                            .accessibilityIdentifier("e29.back")
                    }
                    Spacer(minLength: 0)
                    Button(step == 3 ? data.finishTitle : data.nextTitle) {
                        if step == 3 {
                            onFinish(draft)
                        } else {
                            step += 1
                        }
                    }
                    .buttonStyle(.gristoraPrimary)
                    .disabled(!draft.isComplete(at: step))
                    .accessibilityIdentifier(step == 3 ? "e29.finish" : "e29.next")
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .background(DemlemeColor.bg)
            .navigationTitle(data.text.title)
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e29.accessibilityIdentifier)
    }

    @ViewBuilder
    private func stepContent(_ data: EquipmentWizardScreenData) -> some View {
        switch step {
        case 0:
            VStack(spacing: DemlemeMetric.space2) {
                ForEach(data.choices) { choice in
                    Button {
                        draft.systemType = choice.id
                    } label: {
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                                Text(choice.title).font(.headline)
                                Text(choice.detail)
                                    .font(.footnote)
                                    .foregroundStyle(DemlemeColor.label2)
                            }
                            Spacer()
                            if draft.systemType == choice.id {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundStyle(DemlemeColor.tint)
                                    .accessibilityHidden(true)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(DemlemeMetric.space3)
                    }
                    .buttonStyle(.plain)
                    .background(
                        DemlemeColor.card,
                        in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd)
                    )
                    .accessibilityIdentifier("e29.system.\(choice.id)")
                }
            }
        case 1:
            Group {
                LabeledContent(data.volumeLabels[safe: 0] ?? "") {
                    TextField("", text: $draft.kettleVolume)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.decimalPad)
                }
                LabeledContent(data.volumeLabels[safe: 1] ?? "") {
                    TextField("", text: $draft.targetVolume)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.decimalPad)
                }
            }
            .padding(.vertical, DemlemeMetric.space2)
        case 2:
            Group {
                LabeledContent(data.lossLabels[safe: 0] ?? "") {
                    TextField("", text: $draft.boilLoss).multilineTextAlignment(.trailing)
                }
                LabeledContent(data.lossLabels[safe: 1] ?? "") {
                    TextField("", text: $draft.kettleLoss).multilineTextAlignment(.trailing)
                }
                LabeledContent(data.lossLabels[safe: 2] ?? "") {
                    TextField("", text: $draft.efficiency).multilineTextAlignment(.trailing)
                }
            }
            .padding(.vertical, DemlemeMetric.space2)
        default:
            VStack(spacing: DemlemeMetric.space3) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 44))
                    .foregroundStyle(DemlemeColor.green)
                    .accessibilityHidden(true)
                Text(data.readyTitle).font(.title3.bold())
                Text(data.readyMessage)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(DemlemeColor.label2)
            }
            .frame(maxWidth: .infinity)
            .padding(DemlemeMetric.space6)
        }
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        indices.contains(index) ? self[index] : nil
    }
}

/// E30 / pane-dv — iPad and compact views share data and pairing callbacks. Pairing transport
/// remains in the integration layer; this view never simulates a Bluetooth connection.
struct DevicesIPadScreen: View {
    let phase: ScreenDeliveryPhase<DeviceScreenData>
    let onDiscover: () -> Void
    let onPair: (DeviceListItem) -> Void
    let onRetry: (() -> Void)?

    @State private var state = DeviceScreenState()
    @State private var selectedID: String?

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            NavigationSplitView {
                List {
                    Toggle(data.availableTitle, isOn: $state.availableOnly)
                        .accessibilityIdentifier("e30.available_only")
                    ForEach(state.filtered(data.devices), id: \.id) { device in
                        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                            HStack {
                                Text(device.name).font(.headline)
                                Spacer()
                                if device.needsAttention {
                                    DeliveryStatus(
                                        text: device.lastReading,
                                        tone: .warning
                                    )
                                }
                            }
                            Text(device.connection)
                                .font(.subheadline)
                                .foregroundStyle(DemlemeColor.label2)
                            Text("\(device.assignment) · \(device.lastReading) · \(device.battery)")
                                .font(.footnote)
                                .monospacedDigit()
                        }
                        .contentShape(Rectangle())
                        .onTapGesture { selectedID = device.id }
                        .accessibilityIdentifier("e30.row.\(device.id)")
                    }
                }
                .searchable(text: $state.query, prompt: data.searchPrompt)
                .navigationTitle(data.text.title)
                .toolbar {
                    ToolbarItem(placement: .primaryAction) {
                        Button(data.discoverTitle, action: onDiscover)
                            .accessibilityIdentifier("e30.discover")
                    }
                }
            } detail: {
                ScrollView {
                    if let device = data.devices.first(where: { $0.id == selectedID }) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                            Text(data.detailTitle).font(.title2.bold())
                            DeliveryValueList(values: device.details)
                            Button(data.pairTitle) { onPair(device) }
                                .buttonStyle(.gristoraPrimary)
                                .disabled(!device.isAvailable)
                                .accessibilityIdentifier("e30.pair")
                        }
                        .padding(DemlemeMetric.space4)
                    } else {
                        ContentUnavailableView(data.detailTitle, systemImage: "sensor")
                            .accessibilityIdentifier("e30.detail.empty")
                    }
                }
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e30.accessibilityIdentifier)
    }
}
