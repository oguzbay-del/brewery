import SwiftUI

enum ScreenDeliveryPhase<Value> {
    case loading(ScreenDeliveryText)
    case ready(Value)
    case empty(ScreenDeliveryText)
    case failed(ScreenDeliveryText, message: String)
}

struct ScreenDeliveryStateView<Value, Content: View>: View {
    let phase: ScreenDeliveryPhase<Value>
    let retry: (() -> Void)?
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        switch phase {
        case let .loading(text):
            ProgressView(text.loadingTitle)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("screen.loading")
        case let .ready(value):
            content(value)
        case let .empty(text):
            ContentUnavailableView(text.emptyTitle, systemImage: "tray")
                .accessibilityIdentifier("screen.empty")
        case let .failed(text, message):
            VStack {
                Callout(
                    tone: .error,
                    title: text.errorTitle,
                    message: message,
                    action: retry.map { CalloutAction(title: text.retryTitle, handler: $0) }
                )
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .accessibilityIdentifier("screen.error")
        }
    }
}

struct DeliveryValueList: View {
    let values: [ScreenDeliveryValue]

    var body: some View {
        VStack(spacing: 0) {
            ForEach(values) { value in
                LabeledContent(value.label, value: value.value)
                    .padding(.vertical, DemlemeMetric.space2)
                if value.id != values.last?.id {
                    Divider()
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DemlemeMetric.space3)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
    }
}

struct DeliveryStatus: View {
    let text: String
    let tone: ScreenDeliveryTone

    var body: some View {
        StatusBadge(
            tone: tone.kitTone,
            label: text,
            systemImage: Self.systemImage(for: tone)
        )
    }

    static func systemImage(for tone: ScreenDeliveryTone) -> String {
        switch tone {
        case .ok: "checkmark.circle.fill"
        case .warning: "exclamationmark.triangle.fill"
        case .error: "xmark.octagon.fill"
        case .info: "info.circle.fill"
        case .neutral: "circle"
        }
    }
}

/// E21 / pane-qa — Business: specification results and release decisions.
struct QualityIPadScreen: View {
    let phase: ScreenDeliveryPhase<QualityScreenData>
    let onRelease: (QualityScreenData) -> Void
    let onRetry: (() -> Void)?

    @State private var selectedID: String?

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            NavigationSplitView {
                List(data.measurements, selection: $selectedID) { measurement in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                        HStack {
                            Text(measurement.name).font(.headline)
                            Spacer(minLength: 0)
                            DeliveryStatus(text: measurement.status, tone: measurement.tone)
                        }
                        Text(measurement.result)
                            .font(.title3)
                            .monospacedDigit()
                        Text(measurement.specification)
                            .font(.footnote)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .padding(.vertical, DemlemeMetric.space1)
                    .accessibilityIdentifier("e21.measurement.\(measurement.id)")
                }
                .navigationTitle(data.text.title)
            } detail: {
                ScrollView {
                    VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                        Text(data.text.subtitle)
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(DemlemeColor.label2)
                        if let selected = data.measurements.first(where: { $0.id == selectedID }) {
                            DeliveryValueList(values: [
                                ScreenDeliveryValue(label: selected.name, value: selected.result),
                                ScreenDeliveryValue(label: data.text.subtitle, value: selected.specification),
                            ])
                            .accessibilityIdentifier("e21.selection")
                        }
                        DeliveryValueList(values: data.release.checks)
                        if !QualityScreenPolicy.isReleaseEnabled(data.release) {
                            Callout(tone: .warning, title: data.release.blockedMessage)
                        }
                        Button(data.release.actionTitle) {
                            onRelease(data)
                        }
                        .buttonStyle(.gristoraPrimary)
                        .disabled(!QualityScreenPolicy.isReleaseEnabled(data.release))
                        .accessibilityIdentifier("e21.release")
                    }
                    .padding(DemlemeMetric.space4)
                    .frame(maxWidth: 760, alignment: .leading)
                }
                .navigationTitle(data.text.title)
                .background(DemlemeColor.bg)
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e21.accessibilityIdentifier)
    }
}

/// E22 / pane-cip — Business: local checklist state is sent unchanged through the callback.
struct CipIPadScreen: View {
    let phase: ScreenDeliveryPhase<CipScreenData>
    let onComplete: ([String]) -> Void
    let onRetry: (() -> Void)?

    @State private var state: CipScreenState
    @State private var loadedStepIDs: [String] = []

    init(
        phase: ScreenDeliveryPhase<CipScreenData>,
        onComplete: @escaping ([String]) -> Void,
        onRetry: (() -> Void)? = nil
    ) {
        self.phase = phase
        self.onComplete = onComplete
        self.onRetry = onRetry
        if case let .ready(data) = phase {
            _state = State(initialValue: CipScreenState(steps: data.steps))
        } else {
            _state = State(initialValue: CipScreenState(steps: []))
        }
    }

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    Text(data.assetLabel)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(DemlemeColor.label2)
                    ViewThatFits(in: .horizontal) {
                        HStack(alignment: .top, spacing: DemlemeMetric.space4) {
                            stepColumn(data)
                            packagingColumn(data)
                        }
                        VStack(spacing: DemlemeMetric.space4) {
                            stepColumn(data)
                            packagingColumn(data)
                        }
                    }
                    DeliveryValueList(values: data.details)
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            }
            .background(DemlemeColor.bg)
            .navigationTitle(data.text.title)
            .task {
                let currentIDs = data.steps.map(\.id)
                guard loadedStepIDs != currentIDs else { return }
                state = CipScreenState(steps: data.steps)
                loadedStepIDs = currentIDs
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e22.accessibilityIdentifier)
    }

    private func stepColumn(_ data: CipScreenData) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(data.stepTitle).font(.title3.bold())
            ForEach(data.steps) { step in
                Toggle(isOn: Binding(
                    get: { state.isCompleted(step.id) },
                    set: { state.setCompleted($0, stepID: step.id) }
                )) {
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(step.name).font(.headline)
                        Text("\(step.concentration) · \(step.temperature) · \(step.duration)")
                            .font(.footnote)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                }
                .toggleStyle(.checkbox)
                .accessibilityIdentifier("e22.step.\(step.id)")
            }
            Button(data.completeTitle) {
                onComplete(data.steps.map(\.id).filter(state.isCompleted))
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(!state.canComplete(steps: data.steps))
            .accessibilityIdentifier("e22.complete")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DemlemeMetric.space4)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg))
    }

    private func packagingColumn(_ data: CipScreenData) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(data.packagingTitle).font(.title3.bold())
            ForEach(data.packaging) { record in
                HStack(alignment: .firstTextBaseline) {
                    Text(record.format)
                    Spacer(minLength: 0)
                    Text(record.count).monospacedDigit()
                    Text(record.volume)
                        .foregroundStyle(DemlemeColor.label2)
                        .monospacedDigit()
                }
                .font(.body)
                .accessibilityElement(children: .combine)
                Divider()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DemlemeMetric.space4)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg))
    }
}

/// E23 / pane-kg — Business v2: list, detail, filters and explicit API action callbacks.
struct KegIPadScreen: View {
    let phase: ScreenDeliveryPhase<KegScreenData>
    let onScan: () -> Void
    let onPrint: ([String]) -> Void
    let onRetry: (() -> Void)?

    @State private var state = KegScreenState()
    @State private var selectedID: String?
    @State private var selectedForPrint: Set<String> = []

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            NavigationSplitView {
                List {
                    Picker(data.allStatusesTitle, selection: $state.statusFilter) {
                        Text(data.allStatusesTitle).tag("")
                        ForEach(Array(Set(data.items.map(\.status))).sorted(), id: \.self) { status in
                            Text(status).tag(status)
                        }
                    }
                    ForEach(state.filtered(data.items), id: \.id) { item in
                        HStack(alignment: .top, spacing: DemlemeMetric.space2) {
                            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                                Text(item.serial).font(.headline.monospaced())
                                Text(item.packageType).font(.caption).foregroundStyle(DemlemeColor.label2)
                                DeliveryStatus(text: item.status, tone: item.statusTone)
                            }
                            Spacer(minLength: 0)
                            VStack(alignment: .trailing) {
                                Text(item.lot).font(.subheadline.monospaced())
                                Text(item.lastScan).font(.caption).foregroundStyle(DemlemeColor.label2)
                            }
                        }
                        .padding(.vertical, DemlemeMetric.space1)
                        .contentShape(Rectangle())
                        .onTapGesture { selectedID = item.id }
                        .swipeActions(edge: .trailing) {
                            Button {
                                if selectedForPrint.insert(item.id).inserted {
                                    return
                                }
                                selectedForPrint.remove(item.id)
                            } label: {
                                Label(data.printTitle, systemImage: "printer")
                            }
                        }
                        .accessibilityIdentifier("e23.row.\(item.id)")
                    }
                }
                .searchable(text: $state.query, prompt: data.searchPrompt)
                .navigationTitle(data.text.title)
                .toolbar {
                    ToolbarItem(placement: .primaryAction) {
                        Button(data.scanTitle, action: onScan)
                            .accessibilityIdentifier("e23.scan")
                    }
                }
            } detail: {
                ScrollView {
                    if let item = data.items.first(where: { $0.id == selectedID }) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                            Text(data.detailTitle).font(.title2.bold())
                            DeliveryValueList(values: item.details)
                            Button(data.printTitle) {
                                onPrint(selectedForPrint.isEmpty ? [item.id] : Array(selectedForPrint))
                            }
                            .buttonStyle(.gristoraSecondary)
                            .accessibilityIdentifier("e23.print")
                        }
                        .padding(DemlemeMetric.space4)
                        .accessibilityIdentifier("e23.detail")
                    } else {
                        ContentUnavailableView(data.detailTitle, systemImage: "shippingbox")
                            .accessibilityIdentifier("e23.detail.empty")
                    }
                }
                .navigationTitle(data.text.title)
                .background(DemlemeColor.bg)
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e23.accessibilityIdentifier)
    }
}

/// E24 / pane-sh — iPad list and detail only. Scanning, batch scan and permitted actions stay
/// with the iPhone field-scan implementation owned by #391.
struct FieldScanIPadScreen: View {
    let phase: ScreenDeliveryPhase<[ScanCard]>
    let title: String
    let detailTitle: String
    let onSelect: (ScanCard) -> Void
    let onRetry: (() -> Void)?

    @State private var selectedID: UUID?

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { cards in
            NavigationSplitView {
                List(cards, selection: $selectedID) { card in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(UiText.text("scan.kind_" + card.kind.rawValue))
                            .font(.caption)
                            .foregroundStyle(DemlemeColor.label2)
                        Text(card.label).font(.headline)
                    }
                    .onTapGesture {
                        selectedID = card.id
                        onSelect(card)
                    }
                    .accessibilityIdentifier("e24.row.\(card.id)")
                }
                .navigationTitle(title)
            } detail: {
                if let card = cards.first(where: { $0.id == selectedID }) {
                    ScrollView {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                            Text(detailTitle).font(.title2.bold())
                            Text(card.label).font(.title3.bold())
                            DeliveryValueList(values: card.details.map {
                                ScreenDeliveryValue(label: UiText.text($0.labelKey), value: $0.value)
                            })
                        }
                        .padding(DemlemeMetric.space4)
                    }
                    .accessibilityIdentifier("e24.detail")
                } else {
                    ContentUnavailableView(detailTitle, systemImage: "qrcode.viewfinder")
                        .accessibilityIdentifier("e24.detail.empty")
                }
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e24.accessibilityIdentifier)
    }
}

/// E25 / pane-ym — Business: generation list and harvest action callback.
struct YeastIPadScreen: View {
    let phase: ScreenDeliveryPhase<YeastScreenData>
    let onHarvest: (YeastGeneration) -> Void
    let onRetry: (() -> Void)?

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var selectedID: String?

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            NavigationSplitView {
                List(data.generations, selection: $selectedID) { generation in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                        HStack {
                            Text("\(generation.strain) · \(generation.generation)").font(.headline)
                            Spacer(minLength: 0)
                            DeliveryStatus(text: generation.status, tone: generation.statusTone)
                        }
                        Text(generation.source)
                            .font(.subheadline)
                            .foregroundStyle(DemlemeColor.label2)
                        Text("\(generation.amount) · \(generation.viability) · \(generation.age)")
                            .font(.footnote)
                            .monospacedDigit()
                    }
                    .accessibilityIdentifier("e25.row.\(generation.id)")
                }
                .navigationTitle(data.text.title)
            } detail: {
                ScrollView {
                    if let generation = data.generations.first(where: { $0.id == selectedID }) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                            Text(data.generationTitle).font(.title2.bold())
                            DeliveryValueList(values: generation.details)
                            if horizontalSizeClass != .compact {
                                Button(data.harvestTitle) { onHarvest(generation) }
                                    .buttonStyle(.gristoraPrimary)
                                    .accessibilityIdentifier("e25.harvest")
                            }
                        }
                        .padding(DemlemeMetric.space4)
                    } else {
                        ContentUnavailableView(data.generationTitle, systemImage: "testtube.2")
                            .accessibilityIdentifier("e25.detail.empty")
                    }
                }
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e25.accessibilityIdentifier)
    }
}

/// E26 / pane-rp — Business v2: server-provided metrics and report callbacks.
struct ReportsIPadScreen: View {
    let phase: ScreenDeliveryPhase<ReportScreenData>
    let onReport: (ReportAction) -> Void
    let onRetry: (() -> Void)?

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @SceneStorage("reports.period") private var selectedPeriod = ""

    var body: some View {
        ScreenDeliveryStateView(phase: phase, retry: onRetry) { data in
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    Picker(data.periodLabel, selection: $selectedPeriod) {
                        ForEach(data.periods, id: \.self) { period in
                            Text(period).tag(period)
                        }
                    }
                    .pickerStyle(.segmented)
                    LazyVGrid(
                        columns: [GridItem(.adaptive(minimum: 220), spacing: DemlemeMetric.space3)],
                        spacing: DemlemeMetric.space3
                    ) {
                        ForEach(data.metrics) { metric in
                            SummaryCard(
                                title: metric.title,
                                value: metric.value,
                                unit: metric.unit,
                                footnote: metric.footnote,
                                badge: metric.tone.map {
                                    StatusBadge(
                                        tone: $0.kitTone,
                                        label: metric.footnote,
                                        systemImage: DeliveryStatus.systemImage(for: $0)
                                    )
                                }
                            )
                            .accessibilityIdentifier("e26.metric.\(metric.id)")
                        }
                    }
                    if horizontalSizeClass != .compact {
                        VStack(spacing: 0) {
                            ForEach(data.actions) { action in
                                Button {
                                    onReport(action)
                                } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                                            Text(action.title).font(.headline)
                                            Text(action.detail)
                                                .font(.footnote)
                                                .foregroundStyle(DemlemeColor.label2)
                                        }
                                        Spacer()
                                        Image(systemName: "chevron.forward")
                                            .accessibilityHidden(true)
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(DemlemeMetric.space3)
                                }
                                .buttonStyle(.plain)
                                .accessibilityIdentifier("e26.action.\(action.id)")
                                if action.id != data.actions.last?.id {
                                    Divider()
                                }
                            }
                        }
                        .background(
                            DemlemeColor.card,
                            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg)
                        )
                    }
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            }
            .background(DemlemeColor.bg)
            .navigationTitle(data.text.title)
            .task {
                if !data.periods.contains(selectedPeriod) {
                    selectedPeriod = data.periods.first ?? ""
                }
            }
        }
        .accessibilityIdentifier(ScreenDeliveryKey.e26.accessibilityIdentifier)
    }
}
