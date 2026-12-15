import SwiftUI

struct ProductScreenDependencies {
    let recipeVersionID: String
    let batchStart: any BatchStartService
    let recipeScale: any RecipeScaleService
    let calculationExplanation: any RecipeCalculationExplanationService
    let scanResolve: (any ScanResolveService)?
    var lotTraceability: (any LotTraceabilityService)?

    init(
        recipeVersionID: String,
        batchStart: any BatchStartService,
        recipeScale: any RecipeScaleService,
        calculationExplanation: any RecipeCalculationExplanationService,
        scanResolve: (any ScanResolveService)? = nil,
        lotTraceability: (any LotTraceabilityService)? = nil
    ) {
        self.recipeVersionID = recipeVersionID
        self.batchStart = batchStart
        self.recipeScale = recipeScale
        self.calculationExplanation = calculationExplanation
        self.scanResolve = scanResolve
        self.lotTraceability = lotTraceability
    }
}

struct IPadProductScreensView: View {
    let dependencies: ProductScreenDependencies
    @SceneStorage("screens.e42e51.selection") private var selectionRaw: String = ""

    private var selection: Binding<ProductScreenKey?> {
        Binding(
            get: { ProductScreenKey(rawValue: selectionRaw) },
            set: { selectionRaw = $0?.rawValue ?? "" }
        )
    }

    var body: some View {
        NavigationSplitView {
            List(selection: selection) {
                ForEach(ProductScreenReference.all) { reference in
                    NavigationLink(value: reference.key) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text("\(reference.key.rawValue) · \(ProductScreenCopy.title(reference.key))")
                                .font(.headline)
                            Text(ProductScreenCopy.mode(reference.mode))
                                .font(.footnote)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                        .frame(minHeight: DemlemeMetric.tapMin)
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("screen.row.\(reference.key.rawValue)")
                        .tag(reference.key)
                    }
                }
            }
            .navigationTitle(ProductScreenCopy.text("screen.owner_package"))
            .accessibilityIdentifier("screen.list")
        } detail: {
            if let key = selection.wrappedValue {
                detail(key)
            } else {
                ContentUnavailableView(
                    ProductScreenCopy.text("screen.select"),
                    systemImage: "sidebar.left",
                    description: Text(ProductScreenCopy.text("screen.owner_package"))
                )
                .accessibilityIdentifier("screen.emptySelection")
            }
        }
    }

    @ViewBuilder
    private func detail(_ key: ProductScreenKey) -> some View {
        let reference = ProductScreenReference.reference(for: key)
        if Self.isLabelInformation(key), let service = dependencies.scanResolve {
            LabelInformationScreen(key: key, service: service)
        } else if key == .e50, let service = dependencies.lotTraceability {
            LotTraceabilityScreen(service: service)
        } else if key.rawValue.lowercased() == "e43" {
            QualityDeviationScreen(reference: reference)
        } else if key == .e42 {
            AuditRecordScreen()
        } else if key == .e48 {
            AccountSummaryScreen(key: key, service: AccountSummaryScreen.defaultService)
        } else {
            switch reference.route {
            case .batchStart:
                BatchStartScreen(
                    recipeVersionID: dependencies.recipeVersionID,
                    service: dependencies.batchStart
                )
            case .recipeScale:
                RecipeScaleScreen(
                    recipeVersionID: dependencies.recipeVersionID,
                    service: dependencies.recipeScale
                )
            case .calculationResult:
                HowCalculatedScreen(
                    recipeVersionID: dependencies.recipeVersionID,
                    service: dependencies.calculationExplanation
                )
            case let .blocked(blocker):
                ProductScreenBlockedView(reference: reference, blocker: blocker)
            }
        }
    }

    /// E44 has no route case until #849 lands. Bind on the screen key.
    private static func isLabelInformation(_ key: ProductScreenKey) -> Bool {
        key.rawValue.caseInsensitiveCompare("e44") == .orderedSame
    }
}

struct BatchStartScreen: View {
    let recipeVersionID: String
    let service: any BatchStartService

    @State private var store = ProductScreenStore<BatchStartResult>()
    @State private var name = ""
    @State private var equipmentID = ""
    @State private var targetVolume = ""
    @State private var notes = ""

    var body: some View {
        Form {
            Section {
                LabeledContent(ProductScreenCopy.text("batch.name")) {
                    TextField(ProductScreenCopy.text("batch.name"), text: $name)
                        .accessibilityIdentifier("screen.e46.name")
                }
                LabeledContent(ProductScreenCopy.text("batch.volume")) {
                    TextField(ProductScreenCopy.text("batch.volume"), text: $targetVolume)
                        .keyboardType(.decimalPad)
                        .multilineTextAlignment(.trailing)
                        .accessibilityIdentifier("screen.e46.volume")
                }
                LabeledContent(ProductScreenCopy.text("batch.equipment")) {
                    TextField(ProductScreenCopy.text("batch.equipment"), text: $equipmentID)
                        .accessibilityIdentifier("screen.e46.equipment")
                }
                TextField(ProductScreenCopy.text("batch.notes"), text: $notes, axis: .vertical)
                    .accessibilityIdentifier("screen.e46.notes")
            }
            Section {
                Button(ProductScreenCopy.text("batch.create")) {
                    Task { await create() }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(parsedTargetVolume == nil || store.phase == .loading)
                .accessibilityIdentifier("screen.e46.create")
            }
            phaseContent
        }
        .navigationTitle(ProductScreenCopy.title(.e46))
        .accessibilityIdentifier("screen.e46")
        .frame(maxWidth: DemlemeMetric.contentMax)
        .frame(maxWidth: .infinity)
    }

    private var parsedTargetVolume: Double? {
        guard let value = Double(targetVolume), value > 0 else { return nil }
        return value
    }

    private var request: BatchStartRequest {
        .init(
            recipeVersionID: recipeVersionID,
            name: name.isEmpty ? nil : name,
            targetVolumeL: parsedTargetVolume,
            equipmentID: equipmentID.isEmpty ? nil : equipmentID,
            notes: notes.isEmpty ? nil : notes
        )
    }

    private func create() async {
        let request = request
        await store.run { try await service.start(request) }
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle:
            EmptyView()
        case .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(result):
            Callout(tone: .success, title: "\(result.code) · \(result.name)")
                .accessibilityIdentifier("screen.e46.ready")
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await create() }
            }
        }
    }
}

struct RecipeScaleScreen: View {
    let recipeVersionID: String
    let service: any RecipeScaleService

    @State private var store = ProductScreenStore<RecipeScaleResult>()
    @State private var targetVolume = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                GroupBox {
                    LabeledContent(ProductScreenCopy.text("scale.volume")) {
                        TextField(ProductScreenCopy.text("scale.volume"), text: $targetVolume)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                    }
                    Button(ProductScreenCopy.title(.e47)) {
                        Task { await preview() }
                    }
                    .buttonStyle(.gristoraPrimary)
                    .disabled(parsedTargetVolume == nil || store.phase == .loading)
                }
                phaseContent
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax)
        }
        .navigationTitle(ProductScreenCopy.title(.e47))
        .background(DemlemeColor.bg)
        .accessibilityIdentifier("screen.e47")
    }

    private var parsedTargetVolume: Double? {
        guard let value = Double(targetVolume), value > 0 else { return nil }
        return value
    }

    private func preview() async {
        guard let targetVolume = parsedTargetVolume else { return }
        let request = ScalePreviewRequest(
            recipeVersionID: recipeVersionID,
            targetVolumeL: targetVolume
        )
        await store.run { try await service.preview(request) }
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle:
            Callout(
                tone: .info,
                title: ProductScreenCopy.text("scale.server_title"),
                message: ProductScreenCopy.text("scale.server_message")
            )
        case .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(result):
            ScaleResultView(result: result)
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await preview() }
            }
        }
    }
}

struct ScaleResultView: View {
    let result: RecipeScaleResult

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 220))], spacing: DemlemeMetric.space3) {
                SummaryCard(
                    title: ProductScreenCopy.text("scale.batch_volume"),
                    value: UiText.number(result.batchVolumeL),
                    unit: "L"
                )
                SummaryCard(
                    title: ProductScreenCopy.text("scale.factor"),
                    value: UiText.number(result.factor),
                    unit: "×"
                )
                if let boilVolumeL = result.boilVolumeL {
                    SummaryCard(
                        title: ProductScreenCopy.text("scale.boil_volume"),
                        value: UiText.number(boilVolumeL),
                        unit: "L"
                    )
                }
            }
            if let summary = result.engineSummary {
                CalculationResultView(result: summary)
            }
            if !result.lines.isEmpty {
                GroupBox(ProductScreenCopy.text("scale.amounts")) {
                    ForEach(result.lines) { line in
                        LabeledContent(line.name) {
                            Text("\(UiText.number(line.amount)) \(line.unit)")
                                .monospacedDigit()
                        }
                        Divider()
                    }
                }
            }
        }
        .accessibilityIdentifier("screen.e47.ready")
    }
}

struct HowCalculatedScreen: View {
    let recipeVersionID: String
    let service: any RecipeCalculationExplanationService

    @State private var store = ProductScreenStore<CalculationExplanation>()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                Callout(tone: .info, title: ProductScreenCopy.calculationPartial())
                phaseContent
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
        }
        .navigationTitle(ProductScreenCopy.title(.e51))
        .background(DemlemeColor.bg)
        .task { await load() }
        .accessibilityIdentifier("screen.e51")
    }

    private func load() async {
        let id = recipeVersionID
        await store.run { try await service.explain(recipeVersionID: id) }
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(explanation):
            CalculationExplanationView(explanation: explanation)
                .accessibilityIdentifier("screen.e51.ready")
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }
}

struct CalculationResultView: View {
    let result: CalculationResult

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 180))], spacing: DemlemeMetric.space3) {
                metric("OG", result.og, "SG")
                metric("FG", result.fg, "SG")
                metric("ABV", result.abvPercent, "%")
                metric("IBU", result.ibu, "")
                metric(ProductScreenCopy.text("result.color"), result.colorSRM, "SRM")
            }
            if let engineVersion = result.engineVersion {
                LabeledContent(ProductScreenCopy.text("result.engine"), value: engineVersion)
            }
            if let source = result.source {
                LabeledContent(ProductScreenCopy.text("result.source"), value: source)
            }
        }
    }

    @ViewBuilder
    private func metric(_ title: String, _ value: Double?, _ unit: String) -> some View {
        if let value {
            SummaryCard(title: title, value: UiText.number(value), unit: unit)
        }
    }
}

struct ProductScreenBlockedView: View {
    let reference: ProductScreenReference
    let blocker: ProductScreenBlocker

    var body: some View {
        ContentUnavailableView(
            ProductScreenCopy.blockedTitle(),
            systemImage: "lock.shield",
            description: Text(ProductScreenCopy.blockedMessage(blocker))
        )
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .navigationTitle(ProductScreenCopy.title(reference.key))
        .background(DemlemeColor.bg)
        .accessibilityIdentifier("screen.\(reference.key.rawValue).blocked")
    }
}

/// E43 quality deviation view. The record lifecycle endpoint is missing, so this
/// screen shows the unavailable state only. It has no create, update or close action.
struct QualityDeviationScreen: View {
    let reference: ProductScreenReference

    @State private var store = ProductScreenStore<String>()

    var body: some View {
        content
            .navigationTitle(ProductScreenCopy.title(reference.key))
            .background(DemlemeColor.bg)
            .onAppear { store.markUnavailable() }
            .accessibilityIdentifier("screen.e43")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .unavailable:
            ContentUnavailableView(
                ProductScreenCopy.blockedTitle(),
                systemImage: "lock.shield"
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        default:
            ProgressView(ProductScreenCopy.loading())
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}

struct ProductScreenFailureView<Value: Equatable>: View {
    let phase: ProductScreenPhase<Value>
    let retry: () -> Void

    var body: some View {
        VStack(spacing: DemlemeMetric.space3) {
            Callout(tone: tone, title: message)
            Button(ProductScreenCopy.retry(), action: retry)
                .buttonStyle(.gristoraSecondary)
        }
        .accessibilityIdentifier("screen.failure")
    }

    private var tone: CalloutTone {
        switch phase {
        case .permissionDenied, .signInRequired: .warning
        case .notFound: .info
        default: .error
        }
    }

    private var message: String {
        switch phase {
        case .signInRequired: ProductScreenCopy.signIn()
        case .permissionDenied: ProductScreenCopy.permission()
        case .notFound: ProductScreenCopy.notFound()
        case let .failed(requestID):
            if let requestID {
                "\(ProductScreenCopy.loadError()) · \(requestID)"
            } else {
                ProductScreenCopy.loadError()
            }
        case .idle, .loading, .ready, .unavailable:
            ""
        }
    }
}
