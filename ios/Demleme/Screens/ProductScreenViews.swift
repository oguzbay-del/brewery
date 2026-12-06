import SwiftUI

struct ProductScreenDependencies {
    let recipeVersionID: String
    let batchStart: any BatchStartService
    let recipeScale: any RecipeScaleService
    let calculation: any RecipeCalculationService
    var lotTraceability: (any LotTraceabilityService)? = nil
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
        if key == .e50, let service = dependencies.lotTraceability {
            LotTraceabilityScreen(service: service)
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
                    service: dependencies.calculation
                )
            case let .blocked(blocker):
                ProductScreenBlockedView(reference: reference, blocker: blocker)
            }
        }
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
                }
                LabeledContent(ProductScreenCopy.text("batch.volume")) {
                    TextField(ProductScreenCopy.text("batch.volume"), text: $targetVolume)
                        .keyboardType(.decimalPad)
                        .multilineTextAlignment(.trailing)
                }
                LabeledContent(ProductScreenCopy.text("batch.equipment")) {
                    TextField(ProductScreenCopy.text("batch.equipment"), text: $equipmentID)
                }
                TextField(ProductScreenCopy.text("batch.notes"), text: $notes, axis: .vertical)
            }
            Section {
                Button(ProductScreenCopy.text("batch.create")) {
                    Task { await create() }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(parsedTargetVolume == nil || store.phase == .loading)
            }
            phaseContent
        }
        .navigationTitle(ProductScreenCopy.title(.e46))
        .accessibilityIdentifier("screen.e46")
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
        case .signInRequired, .permissionDenied, .notFound, .failed:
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
        case .signInRequired, .permissionDenied, .notFound, .failed:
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
    let service: any RecipeCalculationService

    @State private var store = ProductScreenStore<CalculationResult>()

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                Callout(tone: .info, title: ProductScreenCopy.calculationPartial())
                phaseContent
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax)
        }
        .navigationTitle(ProductScreenCopy.title(.e51))
        .background(DemlemeColor.bg)
        .task { await load() }
        .accessibilityIdentifier("screen.e51")
    }

    private func load() async {
        let id = recipeVersionID
        await store.run { try await service.calculate(recipeVersionID: id) }
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(result):
            CalculationResultView(result: result)
                .accessibilityIdentifier("screen.e51.ready")
        case .signInRequired, .permissionDenied, .notFound, .failed:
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

struct LotTraceabilityScreen: View {
    let service: any LotTraceabilityService

    @State private var store = ProductScreenStore<LotTraceabilityResult>()
    @State private var lotID = ""

    var body: some View {
        Form {
            Section {
                LabeledContent(ProductScreenCopy.text("lot.id")) {
                    TextField(ProductScreenCopy.text("lot.id"), text: $lotID)
                        .multilineTextAlignment(.trailing)
                }
            }
            Section {
                Button(ProductScreenCopy.text("lot.load")) {
                    Task { await load() }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(trimmedLotID.isEmpty || store.phase == .loading)
            }
            phaseContent
        }
        .navigationTitle(ProductScreenCopy.text("screen.e50.title"))
        .accessibilityIdentifier("screen.e50")
    }

    private var trimmedLotID: String {
        lotID.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func load() async {
        let id = trimmedLotID
        guard !id.isEmpty else { return }
        await store.runTraceability(service: service, lotID: id)
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle:
            EmptyView()
        case .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(result):
            Section {
                if result.movements.isEmpty {
                    Text(ProductScreenCopy.text("lot.movements.empty"))
                        .foregroundStyle(DemlemeColor.label2)
                } else {
                    ForEach(result.movements) { movement in
                        LabeledContent(movement.kind) {
                            Text("\(UiText.number(movement.quantity)) \(movement.unit)")
                                .monospacedDigit()
                        }
                    }
                }
            } header: {
                Text(ProductScreenCopy.text("lot.movements.title"))
            }
            Section {
                if result.containers.isEmpty {
                    Text(ProductScreenCopy.text("lot.containers.empty"))
                        .foregroundStyle(DemlemeColor.label2)
                } else {
                    ForEach(result.containers) { container in
                        LabeledContent(container.code) {
                            Text(container.status)
                        }
                    }
                }
            } header: {
                Text(ProductScreenCopy.text("lot.containers.title"))
            }
        case .signInRequired, .permissionDenied, .notFound, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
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
        case .idle, .loading, .ready:
            ""
        }
    }
}

#if DEBUG
private enum ProductScreenPreviewData {
    static var dependencies: ProductScreenDependencies {
        .init(
            recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d",
            batchStart: FixtureBatchStartService(
                result: .init(
                    id: "0192f1c0-7a3b-7000-8000-00000000000e",
                    code: "B-0002",
                    name: "Pale Ale",
                    stage: "planned",
                    targetVolumeL: 20
                )
            ),
            recipeScale: FixtureRecipeScaleService(
                result: .init(
                    batchVolumeL: 40,
                    boilVolumeL: 50,
                    factor: 2,
                    lines: [
                        .init(
                            id: "fermentables-0",
                            group: "fermentables",
                            name: "Pale Malt",
                            amount: 9,
                            unit: "kg"
                        ),
                    ],
                    engineSummary: calculation
                )
            ),
            calculation: FixtureRecipeCalculationService(result: calculation),
            lotTraceability: FixtureLotTraceabilityService(
                result: .init(
                    movements: [
                        .init(
                            id: "mv-1",
                            kind: "intake",
                            quantity: 25,
                            unit: "kg",
                            occurredAt: nil,
                            note: nil
                        ),
                    ],
                    containers: [
                        .init(id: "ct-1", code: "KEG-001", status: "filled", location: nil),
                    ]
                )
            )
        )
    }

    private static var calculation: CalculationResult {
        .init(
            og: 1.052,
            fg: 1.012,
            abvPercent: 5.2,
            ibu: 40,
            colorSRM: 6,
            engineVersion: "1.0.0",
            source: "engine"
        )
    }
}

#Preview("IPAD-05 · light") {
    IPadProductScreensView(dependencies: ProductScreenPreviewData.dependencies)
        .preferredColorScheme(.light)
}

#Preview("IPAD-05 · dark") {
    IPadProductScreensView(dependencies: ProductScreenPreviewData.dependencies)
        .preferredColorScheme(.dark)
}

#Preview("IPAD-05 · accessibility") {
    IPadProductScreensView(dependencies: ProductScreenPreviewData.dependencies)
        .dynamicTypeSize(.accessibility5)
}

#Preview("E50 · light") {
    NavigationStack {
        LotTraceabilityScreen(
            service: FixtureLotTraceabilityService(
                result: .init(
                    movements: [
                        .init(
                            id: "mv-1",
                            kind: "intake",
                            quantity: 25,
                            unit: "kg",
                            occurredAt: nil,
                            note: nil
                        ),
                        .init(
                            id: "mv-2",
                            kind: "transfer",
                            quantity: 10,
                            unit: "kg",
                            occurredAt: nil,
                            note: nil
                        ),
                    ],
                    containers: [
                        .init(id: "ct-1", code: "KEG-001", status: "filled", location: nil),
                    ]
                )
            )
        )
    }
    .preferredColorScheme(.light)
}

#Preview("E50 · dark") {
    NavigationStack {
        LotTraceabilityScreen(
            service: FixtureLotTraceabilityService(
                result: .init(movements: [], containers: [])
            )
        )
    }
    .preferredColorScheme(.dark)
}
#endif
