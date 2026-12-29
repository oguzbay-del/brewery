import Foundation
import SwiftUI

struct OperatorAlert: Identifiable, Sendable, Equatable {
    let id: String
    let priority: Int
    let label: String
    let detail: String
    let acknowledged: Bool
    let acknowledgedBy: String?
}

struct OperatorTank: Identifiable, Sendable, Equatable {
    let id: String
    let vessel: String
    let batch: String
    let stage: String
    let values: [DeliveryLabelValue]
    let task: String?
    let alertPriority: Int?
    /// The time of the last reading when the server marks it as old. The server decides.
    let staleReadingAt: Date?

    init(
        id: String,
        vessel: String,
        batch: String,
        stage: String,
        values: [DeliveryLabelValue],
        task: String?,
        alertPriority: Int? = nil,
        staleReadingAt: Date? = nil
    ) {
        self.id = id
        self.vessel = vessel
        self.batch = batch
        self.stage = stage
        self.values = values
        self.task = task
        self.alertPriority = alertPriority
        self.staleReadingAt = staleReadingAt
    }
}

struct OperatorScreenModel: Sendable, Equatable {
    let operatorName: String
    let alerts: [OperatorAlert]
    let tanks: [OperatorTank]
    let canWrite: Bool

    init(
        operatorName: String,
        alerts: [OperatorAlert],
        tanks: [OperatorTank],
        canWrite: Bool = true
    ) {
        self.operatorName = operatorName
        self.alerts = alerts
        self.tanks = tanks
        self.canWrite = canWrite
    }

    var isEmpty: Bool {
        alerts.isEmpty && tanks.isEmpty
    }
}

struct OperatorView: View {
    let state: DeliveryScreenState<OperatorScreenModel>
    let copy: Copy
    let acknowledge: (OperatorAlert) -> Void
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    struct Copy: Sendable {
        var title = DeliveryText(key: "operator.title", fallback: "Operator view")
        let alerts = DeliveryText(key: "operator.alerts", fallback: "Alerts")
        let acknowledge = DeliveryText(key: "operator.acknowledge", fallback: "Acknowledge")
        let acknowledged = DeliveryText(key: "operator.acknowledged", fallback: "Acknowledged")
        let tanks = DeliveryText(key: "operator.tanks", fallback: "Production")
        let priorityLabel = DeliveryText(key: "operator.priority", fallback: "Priority")
        let loading = DeliveryText(key: "operator.loading", fallback: "Loading")
        let empty = DeliveryText(key: "operator.empty", fallback: "No production board")
        let failure = DeliveryText(key: "operator.failure", fallback: "Could not load the production board")

        func emptyTank(_ locale: KatalogLocale = .device) -> String {
            OperatorISA101.emptyCopy(locale: locale)
        }

        /// E09 (`pane-pr`) shows the same board with its own title.
        static var productionBoard: Copy {
            var copy = Copy()
            copy.title = DeliveryText(key: "production_board.title", fallback: "Production board")
            return copy
        }
    }

    init(
        model: OperatorScreenModel,
        copy: Copy = .init(),
        acknowledge: @escaping (OperatorAlert) -> Void
    ) {
        self.state = .ready(model)
        self.copy = copy
        self.acknowledge = acknowledge
    }

    init(
        state: DeliveryScreenState<OperatorScreenModel>,
        copy: Copy = .init(),
        acknowledge: @escaping (OperatorAlert) -> Void
    ) {
        self.state = state
        self.copy = copy
        self.acknowledge = acknowledge
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e55") {
            DeliveryStateView(
                state: state,
                loading: copy.loading,
                empty: copy.empty,
                failure: copy.failure
            ) { model in
                boardContent(model)
            }
        }
        .background(DemlemeColor.hpBg)
    }

    private func boardContent(_ model: OperatorScreenModel) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                Text(model.operatorName)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.hpInk2)
                if !model.alerts.isEmpty {
                    alertList(model: model)
                }
                tankGrid(model: model)
            }
        }
        .scrollIndicators(.visible)
    }

    private func alertList(model: OperatorScreenModel) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(copy.alerts.localized())
                .font(.headline)
                .foregroundStyle(DemlemeColor.hpInk)
            ForEach(model.alerts) { alert in
                HStack(alignment: .top, spacing: DemlemeMetric.space3) {
                    AlarmMark(
                        priority: alert.priority,
                        accessibilityText: "\(copy.priorityLabel.localized()) \(AlarmMark.clamped(alert.priority))"
                    )
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(alert.label)
                            .font(.body.weight(.semibold))
                        Text(alert.detail)
                            .font(.subheadline)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .foregroundStyle(DemlemeColor.hpInk)
                    Spacer(minLength: 0)
                    if alert.acknowledged {
                        VStack(alignment: .trailing, spacing: DemlemeMetric.space1) {
                            Image(systemName: "checkmark")
                                .accessibilityHidden(true)
                            Text(alert.acknowledgedBy ?? copy.acknowledged.localized())
                                .font(.caption)
                        }
                        .foregroundStyle(DemlemeColor.hpInk2)
                    } else {
                        Button(copy.acknowledge.localized()) { acknowledge(alert) }
                            .buttonStyle(.gristoraSecondary)
                            .accessibilityIdentifier("e55.acknowledge.\(alert.id)")
                            .disabled(!model.canWrite)
                    }
                }
                .padding(DemlemeMetric.space3)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(DemlemeColor.hpTile)
                .clipShape(RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous))
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("e55.alert.\(alert.id)")
            }
        }
    }

    private func tankGrid(model: OperatorScreenModel) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(copy.tanks.localized())
                .font(.headline)
                .foregroundStyle(DemlemeColor.hpInk)
            LazyVGrid(
                columns: Array(
                    repeating: GridItem(.flexible(minimum: 260), spacing: DemlemeMetric.space3),
                    count: DeliveryViewport(horizontalSizeClass: horizontalSizeClass).columnCount
                ),
                alignment: .leading,
                spacing: DemlemeMetric.space3
            ) {
                ForEach(model.tanks) { tank in
                    OperatorTankCard(
                        tank: tank,
                        priorityLabel: copy.priorityLabel.localized(),
                        emptyLabel: copy.emptyTank()
                    )
                }
            }
        }
    }
}

struct OperatorScreen: View {
    let store: OperatorStore
    let copy: OperatorView.Copy
    let liveRefresh: Bool
    @Environment(\.scenePhase) private var scenePhase

    init(store: OperatorStore, copy: OperatorView.Copy = .init(), liveRefresh: Bool = false) {
        self.store = store
        self.copy = copy
        self.liveRefresh = liveRefresh
    }

    var body: some View {
        OperatorView(
            state: store.phase,
            copy: copy,
            acknowledge: { alert in
                Task { await store.acknowledge(alert) }
            }
        )
        .task(id: liveRefresh ? scenePhase : .active) {
            if liveRefresh {
                guard scenePhase == .active else { return }
                await store.monitor { try await Task.sleep(for: .seconds(30)) }
            } else {
                await store.load()
            }
        }
    }
}

/// Feature entry point for the iPad navigation owner. Keep state scoped to the selected workspace.
struct LiveOperatorBoardScreen: View {
    let api: APIClient
    let workspaceID: String
    let operatorName: String
    var copy = OperatorView.Copy()

    var body: some View {
        WorkspaceBoard(api: api, workspaceID: workspaceID, operatorName: operatorName, copy: copy)
            .id(workspaceID)
    }

    private struct WorkspaceBoard: View {
        @State private var store: OperatorStore
        private let copy: OperatorView.Copy

        @MainActor
        init(api: APIClient, workspaceID: String, operatorName: String, copy: OperatorView.Copy) {
            self.copy = copy
            _store = State(initialValue: OperatorStore(
                service: OperatorBoardLiveService(api: api, workspaceID: workspaceID, operatorName: operatorName)
            ))
        }

        var body: some View {
            OperatorScreen(store: store, copy: copy, liveRefresh: true)
        }
    }
}

private struct OperatorTankCard: View {
    let tank: OperatorTank
    let priorityLabel: String
    let emptyLabel: String

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    if !tank.vessel.isEmpty {
                        Text(tank.vessel)
                            .font(tank.batch.isEmpty ? .headline : .caption.weight(.semibold))
                            .foregroundStyle(DemlemeColor.hpInk2)
                    }
                    if !tank.batch.isEmpty {
                        Text(tank.batch)
                            .font(.headline)
                            .foregroundStyle(DemlemeColor.hpInk)
                    }
                    if !tank.stage.isEmpty {
                        Text(tank.stage)
                            .font(.subheadline)
                            .foregroundStyle(DemlemeColor.hpInk2)
                    }
                }
                Spacer(minLength: 0)
                if let priority = tank.alertPriority {
                    VStack(alignment: .trailing, spacing: DemlemeMetric.space1) {
                        AlarmMark(
                            priority: priority,
                            accessibilityText: "\(priorityLabel) \(AlarmMark.clamped(priority))"
                        )
                        Text(OperatorISA101.deviationWord(priority: priority))
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(StatusBadge.color(for: StatusBadge.tone(forPriority: priority)))
                    }
                }
            }
            if let readingAt = tank.staleReadingAt {
                Label {
                    Text(OperatorText.dataStale(readingAt))
                } icon: {
                    Image(systemName: "timer")
                }
                .font(.caption)
                .foregroundStyle(DemlemeColor.hpInk2)
                .accessibilityIdentifier("e55.tank.\(tank.id).stale")
            }
            if OperatorISA101.tankHasData(tank) {
                ForEach(tank.values) { field in
                    OperatorScaleValue(field: field)
                }
                if let task = tank.task {
                    Text(task)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(taskInk)
                        .padding(DemlemeMetric.space2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                Text(emptyLabel)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.hpInk2)
                    .accessibilityIdentifier("e55.tank.\(tank.id).empty")
            }
            Spacer(minLength: 0)
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(DemlemeColor.hpTile)
        .clipShape(RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("e55.tank.\(tank.id)")
    }

    private var taskInk: Color {
        tank.alertPriority == nil ? DemlemeColor.hpInk2 : DemlemeColor.hpInk
    }
}

/// ISA-101 scale: `hp-track` rail and `hp-band` as the normal-range band only.
struct OperatorScaleRail: View {
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(DemlemeColor.hpTrack)
                Capsule()
                    .fill(DemlemeColor.hpBand)
                    .frame(width: max(geo.size.width * 0.4, 8))
                    .offset(x: geo.size.width * 0.3)
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

private struct OperatorScaleValue: View {
    let field: DeliveryLabelValue

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(field.label.localized())
                .font(.caption)
                .foregroundStyle(DemlemeColor.hpInk2)
            HStack(alignment: .firstTextBaseline, spacing: 0) {
                Text(field.value)
                    .font(.body.monospacedDigit().weight(.medium))
                    .foregroundStyle(DemlemeColor.hpInk)
                    .fixedSize(horizontal: false, vertical: true)
                if let unit = field.unit, !unit.isEmpty {
                    Text(SummaryCard.figure("", unit: unit))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.hpInk2)
                }
            }
            OperatorScaleRail()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Presentation rules for the ISA-101 operator board. No calculation.
enum OperatorISA101 {
    /// Task text never uses the normal-range band as a fill.
    static let taskFillIsBand = false

    static func emptyCopy(locale: KatalogLocale = .device) -> String {
        IPadText.state("empty", locale: locale)
    }

    static func tankHasData(_ tank: OperatorTank) -> Bool {
        !tank.batch.isEmpty
            || !tank.stage.isEmpty
            || !tank.values.isEmpty
            || tank.task != nil
            || tank.staleReadingAt != nil
    }

    static func deviationWord(priority: Int, locale: KatalogLocale = .device) -> String {
        switch AlarmMark.clamped(priority) {
        case 1: locale == .tr ? "Alarm" : "Alarm"
        case 2: locale == .tr ? "Uyarı" : "Warning"
        default: locale == .tr ? "Dikkat" : "Caution"
        }
    }
}

#if DEBUG
#Preview("E55 · ISA-101") {
    NavigationStack {
        OperatorView(
            model: OperatorScreenModel(
                operatorName: "Mert D. · Operator",
                alerts: [
                    OperatorAlert(
                        id: "temperature",
                        priority: 1,
                        label: "FV4 temperature 20.6 °C",
                        detail: "Target 18 ± 1; check glycol valve",
                        acknowledged: false,
                        acknowledgedBy: nil
                    ),
                ],
                tanks: [
                    OperatorTank(
                        id: "fv4",
                        vessel: "FV4 · 5 hL",
                        batch: "Bal Mead #9",
                        stage: "Fermentation · day 3",
                        values: [
                            DeliveryLabelValue(
                                id: "temperature",
                                label: DeliveryText(key: "field.temperature", fallback: "Temperature"),
                                value: "20.6",
                                unit: "°C"
                            ),
                            DeliveryLabelValue(
                                id: "gravity",
                                label: DeliveryText(key: "field.gravity", fallback: "SG"),
                                value: "1.082"
                            ),
                        ],
                        task: "Temperature above target",
                        alertPriority: 1
                    ),
                    OperatorTank(
                        id: "fv5",
                        vessel: "Fermenter 4",
                        batch: "",
                        stage: "",
                        values: [],
                        task: nil
                    ),
                ]
            ),
            copy: .init(),
            acknowledge: { _ in }
        )
    }
    .preferredColorScheme(.light)
}
#endif
