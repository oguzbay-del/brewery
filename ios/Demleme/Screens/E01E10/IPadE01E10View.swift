import SwiftUI

struct IPadE01E10View: View {
    @State private var store: IPadE01E10Store
    @SceneStorage("ipad.e01e10.screen") private var screenRaw = IPadScreenKey.e01.rawValue
    @SceneStorage("ipad.e01e10.inspector") private var showInspector = false
    private let templateFlow: RecipeTemplateFlow?
    /// The live services of the pane actions. `nil` keeps the read summary (fixtures, previews).
    private let live: AppLive?

    init(
        initialScreen: IPadScreenKey = .e01,
        service: any IPadE01E10Service,
        templateFlow: RecipeTemplateFlow? = nil,
        live: AppLive? = nil
    ) {
        self.templateFlow = templateFlow
        self.live = live
        _store = State(initialValue: IPadE01E10Store(service: service))
        // One key for each entry: a restored selection of one entry must not open another screen.
        _screenRaw = SceneStorage(
            wrappedValue: initialScreen.rawValue,
            "ipad.e01e10.screen.\(initialScreen.rawValue)"
        )
    }

    private var selectedScreen: IPadScreenKey {
        IPadScreenKey(rawValue: screenRaw) ?? .e01
    }

    private var selectedScreenBinding: Binding<String?> {
        Binding(
            get: { screenRaw },
            set: { screenRaw = $0 ?? IPadScreenKey.e01.rawValue }
        )
    }

    var body: some View {
        NavigationSplitView {
            List(selection: selectedScreenBinding) {
                ForEach(IPadScreenKey.allCases) { screen in
                    // The selected row has a grey background: the tint gets only 4.07:1 there, for the
                    // text and for the icon. The audit reads the row as one element.
                    Label {
                        Text(screen.title)
                            .fixedSize(horizontal: false, vertical: true)
                    } icon: {
                        Image(systemName: screen.systemImage)
                    }
                    .foregroundStyle(DemlemeColor.label)
                    .tag(screen.rawValue)
                    .accessibilityIdentifier("ipad.screen.\(screen.rawValue)")
                }
            }
            .navigationTitle(IPadText.state("screen"))
        } detail: {
            detail
                .navigationTitle(selectedScreen.title)
                .navigationBarTitleDisplayMode(.inline)
                .modifier(BlankRecipeToolbar(live: live, isShown: selectedScreen == .e01))
                .toolbar {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            showInspector.toggle()
                        } label: {
                            Label(IPadText.state("details"), systemImage: "sidebar.trailing")
                        }
                        .accessibilityIdentifier("ipad.package.inspector_toggle")
                    }
                }
                .inspector(isPresented: $showInspector) {
                    IPadScreenInspector(screen: selectedScreen)
                        .inspectorColumnWidth(
                            min: DemlemeMetric.inspectorMin,
                            ideal: DemlemeMetric.inspectorIdeal,
                            max: DemlemeMetric.inspectorMax
                        )
                }
                .task(id: selectedScreen) {
                    // A working view loads its own data.
                    guard live == nil || !IPadE01E10Features.replacedOverviews.contains(selectedScreen) else { return }
                    await store.load(selectedScreen)
                }
        }
        .tint(DemlemeColor.tint)
    }

    @ViewBuilder
    private var detail: some View {
        if let live, IPadE01E10Features.replacedOverviews.contains(selectedScreen) {
            IPadE01E10FeaturePane(live: live, screen: selectedScreen)
        } else {
            recordDetail
        }
    }

    @ViewBuilder
    private var recordDetail: some View {
        switch store.phase {
        case .idle, .loading:
            StateView(kind: .loading, title: IPadText.state("loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: IPadText.state("empty"),
                message: IPadText.state("empty_message"),
                actionTitle: IPadText.state("retry")
            ) {
                Task { await store.reload() }
            }
        case let .ready(snapshot):
            snapshotView(snapshot)
        case let .detail(snapshot, recordID, title):
            VStack(spacing: 0) {
                HStack {
                    Button {
                        store.closeDetail()
                    } label: {
                        Label(
                            IPadText.screenTitle(selectedScreen),
                            systemImage: "chevron.backward"
                        )
                    }
                    .buttonStyle(.gristoraSecondary)
                    Spacer()
                }
                .padding(DemlemeMetric.space4)
                if let live, IPadE01E10Features.replacedDetails.contains(selectedScreen) {
                    IPadE01E10FeaturePane(live: live, screen: selectedScreen, recordID: recordID)
                } else {
                    snapshotView(snapshot, detailTitle: title)
                }
            }
        case let .permission(failure):
            StateView(
                kind: failure == .noWorkspace ? .empty : .permission,
                title: permissionTitle(failure),
                message: IPadText.state("permission")
            )
        case let .failed(failure):
            StateView(
                kind: .error,
                title: IPadText.state("error"),
                message: failureMessage(failure),
                actionTitle: IPadText.state("retry")
            ) {
                Task { await store.reload() }
            }
        }
    }

    @ViewBuilder
    private func snapshotView(
        _ snapshot: IPadScreenSnapshot,
        detailTitle: String? = nil
    ) -> some View {
        ResponsivePage {
            VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                if let detailTitle {
                    Text(detailTitle)
                        .font(.largeTitle.bold())
                        .foregroundStyle(DemlemeColor.label)
                        .accessibilityIdentifier("ipad.package.detail_title")
                }

                if selectedScreen == .e01, let templateFlow {
                    RecipeTemplateStartButton(flow: templateFlow)
                }

                if selectedScreen == .e10 {
                    Callout(
                        tone: .info,
                        title: IPadText.state("first_launch_title"),
                        message: IPadText.state("first_launch_message")
                    )
                    .accessibilityIdentifier("ipad.e10.first_launch")
                }

                if let chart = snapshot.fermentationChart {
                    FermentationChartView(data: chart)
                }

                if selectedScreen == .e09 {
                    productionBoard(snapshot)
                } else {
                    standardSections(snapshot)
                }

                if let gap = selectedScreen.implementationGap,
                   live == nil || !IPadE01E10Features.handledScreens.contains(selectedScreen) {
                    Callout(
                        tone: .info,
                        title: IPadText.state("gap"),
                        message: gap
                    )
                    .accessibilityIdentifier("ipad.package.gap.\(selectedScreen.rawValue)")
                }
            }
        }
    }

    @ViewBuilder
    private func standardSections(_ snapshot: IPadScreenSnapshot) -> some View {
        ForEach(snapshot.sections) { section in
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text(section.title)
                    .font(.title2.bold())
                    .foregroundStyle(DemlemeColor.label)
                sectionContent(section)
            }
        }
    }

    @ViewBuilder
    private func sectionContent(_ section: IPadScreenSection) -> some View {
        if selectedScreen == .e03 {
            boilScheduleLane(section.records)
        } else {
            AdaptiveCardGrid {
                if section.records.isEmpty {
                    StateView(kind: .empty, title: IPadText.state("empty"))
                        .frame(minHeight: 160)
                } else {
                    ForEach(section.records) { record in
                        IPadRecordCard(
                            record: record,
                            canOpen: store.canOpen(record: record)
                        ) {
                            Task { await store.open(record: record) }
                        }
                    }
                }
            }
        }
    }

    /// E03 draws its records as a vertical timeline lane. The lane shows server
    /// records only. It does not calculate a schedule.
    @ViewBuilder
    private func boilScheduleLane(_ records: [IPadScreenRecord]) -> some View {
        if records.isEmpty {
            StateView(kind: .empty, title: IPadText.state("empty"))
                .frame(minHeight: 160)
        } else {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                ForEach(records) { record in
                    HStack(alignment: .top, spacing: DemlemeMetric.space3) {
                        Image(systemName: "flame.fill")
                            .font(.body)
                            .foregroundStyle(DemlemeColor.tint)
                            .accessibilityHidden(true)
                        IPadRecordCard(
                            record: record,
                            canOpen: store.canOpen(record: record)
                        ) {
                            Task { await store.open(record: record) }
                        }
                    }
                }
            }
            .accessibilityIdentifier("ipad.e03.timeline")
        }
    }
}

// The production board. In an extension, so that the struct body stays in the SwiftLint limit.
extension IPadE01E10View {
    /// E09 production board: vessels and batches side by side, drawn from server data.
    @ViewBuilder
    private func productionBoard(_ snapshot: IPadScreenSnapshot) -> some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space5) {
            ForEach(snapshot.sections) { section in
                boardColumn(section)
            }
        }
        .accessibilityIdentifier("ipad.production.board")
    }

    @ViewBuilder
    private func boardColumn(_ section: IPadScreenSection) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(section.title)
                .font(.title2.bold())
                .foregroundStyle(DemlemeColor.label)
            if section.records.isEmpty {
                StateView(kind: .empty, title: IPadText.state("empty"))
                    .frame(minHeight: 160)
            } else {
                ForEach(section.records) { record in
                    IPadRecordCard(
                        record: record,
                        canOpen: store.canOpen(record: record)
                    ) {
                        Task { await store.open(record: record) }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }
}

// Failure texts. In an extension, so that the struct body stays in the SwiftLint limit.
extension IPadE01E10View {
    private func permissionTitle(_ failure: IPadScreenFailure) -> String {
        switch failure {
        case .noWorkspace: IPadText.state("no_workspace")
        case .signInRequired: IPadText.state("sign_in")
        case .forbidden, .unavailable, .request: IPadText.state("permission")
        }
    }

    private func failureMessage(_ failure: IPadScreenFailure) -> String {
        if case let .request(requestID) = failure, let requestID {
            return "\(IPadText.state("error_message")) \(requestID)"
        }
        return IPadText.state("error_message")
    }
}

private struct IPadRecordCard: View {
    let record: IPadScreenRecord
    let canOpen: Bool
    let open: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text(record.title)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if canOpen {
                    Image(systemName: "chevron.forward")
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityHidden(true)
                }
            }
            if let summary = record.summary {
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(record.fields) { field in
                LabeledContent(field.label) {
                    Text(field.value)
                        .multilineTextAlignment(.trailing)
                        .foregroundStyle(DemlemeColor.label)
                }
            }
            if canOpen {
                Button(IPadText.state("details"), action: open)
                    .buttonStyle(.gristoraSecondary)
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .topLeading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("ipad.record.\(record.id)")
    }
}

private struct IPadScreenInspector: View {
    let screen: IPadScreenKey

    var body: some View {
        List {
            Section(IPadText.state("screen")) {
                LabeledContent(IPadText.state("screen"), value: screen.displayKey)
                LabeledContent("Panel", value: screen.panelID)
                LabeledContent(IPadText.state("mode"), value: screen.mode.title(locale: .device))
            }
            Section(IPadText.state("api")) {
                ForEach(screen.apiNames, id: \.self) { operation in
                    Text(operation)
                        .textSelection(.enabled)
                }
            }
            if let gap = screen.implementationGap {
                Section(IPadText.state("gap")) {
                    Text(gap)
                }
            }
        }
        .accessibilityIdentifier("ipad.package.inspector")
    }
}
