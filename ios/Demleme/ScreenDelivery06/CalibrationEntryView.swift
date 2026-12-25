import SwiftUI

/// E54 (`pane-cl`): the user selects a profile. The server suggestion for it is the only value
/// that the user can accept. Measured brews give the brewhouse yield as information;
/// `CalibrationScreen` shows it and writes nothing.
struct CalibrationEntryView: View {
    private struct ProposalRequest: Identifiable {
        let id = UUID()
        let equipmentID: String
        let observations: [CalibrationObservationInput]
    }

    private let api: APIClient
    private let workspace: WorkspaceResolver

    @State private var store: CalibrationEntryStore
    @State private var request: ProposalRequest?
    @State private var suggestion: CalibrationSuggestionModel?

    init(api: APIClient, workspace: WorkspaceResolver) {
        self.api = api
        self.workspace = workspace
        let service = LiveCalibrationService(api: api, workspace: workspace)
        _store = State(initialValue: CalibrationEntryStore { try await service.equipmentList() })
    }

    var body: some View {
        content
            .navigationTitle(UiText.text("calibration.title"))
            .accessibilityIdentifier("screen.e54.entry")
            .task { await store.reload() }
            .task(id: store.selectedID) { await loadSuggestion() }
            .refreshable {
                await store.reload()
                await suggestion?.load()
            }
            // The picker shows the efficiency of the profile: read it again after an accept.
            .onChange(of: suggestion?.notice) { _, notice in
                if notice == .updated { Task { await store.reload() } }
            }
            .modifier(CalibrationConfirmation(model: suggestion))
            .sheet(
                item: $request,
                onDismiss: { Task { await store.reload() } },
                content: { proposalSheet($0) }
            )
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            StateView(kind: .loading, title: UiText.text("calibration.loading"))
        case .empty:
            StateView(kind: .empty, title: UiText.text("calibration.no_equipment"))
        case .failed:
            StateView(
                kind: .error,
                title: UiText.text("calibration.failed"),
                actionTitle: UiText.text("ipad_route.retry"),
                action: { Task { await store.reload() } }
            )
        case let .ready(equipment):
            form(equipment)
        }
    }

    private func form(_ equipment: [CalibrationEquipment]) -> some View {
        Form {
            Section {
                Picker(UiText.text("calibration.equipment"), selection: $store.selectedID) {
                    ForEach(equipment) { item in
                        Text("\(item.name ?? "") · \(LiveCalibrationService.percent(item.efficiencyPct))")
                            .tag(item.id)
                    }
                }
                .accessibilityIdentifier("e54.equipment")
            }
            if let suggestion {
                CalibrationSuggestionSection(
                    model: suggestion, idPrefix: "e54", emptyText: UiText.text("calibration.empty")
                )
            }
            Section(UiText.text("calibration.brewhouse_yield")) {
                Text(UiText.text("calibration.brewhouse_note"))
                    .foregroundStyle(DemlemeColor.label2)
                ScreenTipView(.calibrationMeasurement)
            }
            ForEach($store.rows) { $row in
                Section(UiText.text("calibration.brew")) {
                    field("calibration.wort_volume", text: $row.volume)
                    field("calibration.wort_extract", text: $row.extract)
                    field("calibration.malt_weight", text: $row.malt)
                    Toggle(UiText.text("calibration.measured_hot"), isOn: $row.measuredHot)
                }
            }
            Section {
                Button(UiText.text("calibration.add_brew")) { store.addRow() }
                    .disabled(store.rows.count >= CalibrationEntryStore.maxRows)
                    .accessibilityIdentifier("e54.add_brew")
                Button(UiText.text("calibration.brewhouse_propose"), action: propose)
                    .buttonStyle(.gristoraPrimary)
                    .disabled(store.observations == nil || store.selectedID.isEmpty)
                    .accessibilityIdentifier("e54.propose")
            }
        }
    }

    private func field(_ key: String, text: Binding<String>) -> some View {
        TextField(UiText.text(key), text: text)
            .keyboardType(.decimalPad)
            .frame(minHeight: 44)
    }

    private func propose() {
        guard let observations = store.observations else { return }
        request = ProposalRequest(equipmentID: store.selectedID, observations: observations)
    }

    private func loadSuggestion() async {
        let equipmentID = store.selectedID
        guard !equipmentID.isEmpty else {
            suggestion = nil
            return
        }
        if suggestion?.subject != CalibrationSubject.equipment(equipmentID) {
            suggestion = CalibrationSuggestionModel(
                subject: .equipment(equipmentID),
                service: LiveCalibrationSuggestionService(api: api, workspace: workspace)
            )
        }
        await suggestion?.load()
    }

    private func proposalSheet(_ request: ProposalRequest) -> some View {
        NavigationStack {
            CalibrationScreen(
                store: CalibrationStore(
                    equipmentID: request.equipmentID,
                    service: LiveCalibrationService(
                        api: api, workspace: workspace, observations: request.observations
                    )
                ),
                copy: .init(
                    rule: DeliveryText(
                        key: "calibration.brewhouse_note",
                        fallback: "This is not the recipe efficiency. It does not change the equipment profile."
                    )
                )
            )
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("calibration.close")) { self.request = nil }
                }
            }
        }
    }
}
