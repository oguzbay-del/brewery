import SwiftUI

/// E45: the daily tank round. One card for each vessel; the server gives the values and the alerts.
struct DailyTankRoundScreen: View {
    @State private var store: DailyTankRoundStore

    init(service: any DailyTankRoundService) {
        _store = State(initialValue: DailyTankRoundStore(service: service))
    }

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .navigationTitle(UiText.text("tank_round.title"))
            .background(DemlemeColor.bg)
            .accessibilityIdentifier("screen.e45")
            .task { await store.load() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            StateView(kind: .loading, title: UiText.text("tank_round.loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: UiText.text("tank_round.empty"),
                actionTitle: UiText.text("ipad_route.retry"),
                action: reload
            )
        case .failed(.forbidden):
            IPadRouteBlockedView(gate: .denied)
        case let .failed(failure):
            StateView(
                kind: .error,
                title: UiText.text("tank_round.failed"),
                message: Self.requestID(failure),
                actionTitle: UiText.text("ipad_route.retry"),
                action: reload
            )
        case let .ready(rows):
            ScrollView {
                LazyVStack(spacing: DemlemeMetric.space3) {
                    ForEach(rows) { TankRoundCard(row: $0) }
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax)
                .frame(maxWidth: .infinity)
            }
            .refreshable { await store.load() }
        }
    }

    private static func requestID(_ failure: IPadScreenFailure) -> String? {
        if case let .request(requestID) = failure { return requestID }
        return nil
    }

    private func reload() {
        Task { await store.load() }
    }
}

/// The catalog texts of the codes that the tank tour sends. An unknown code shows as sent.
enum TankRoundText {
    static func status(_ status: String, locale: KatalogLocale = .device) -> String {
        let key = status == "empty" ? "tank_round.status_empty" : "production_board.batch_stage_\(status)"
        return UiText.text(key, locale: locale, fallback: status)
    }

    static func alert(_ code: String, locale: KatalogLocale = .device) -> String {
        UiText.text("tank_round.alert.\(code)", locale: locale, fallback: code)
    }
}

private struct TankRoundCard: View {
    let row: TankRoundRow

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .firstTextBaseline) {
                Text(row.vesselName)
                    .font(.headline)
                Spacer()
                Text(TankRoundText.status(row.status))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            if let batchName = row.batchName {
                Text(batchName)
            }
            details
            ForEach(Array(row.alerts.enumerated()), id: \.offset) { _, alert in
                Label(TankRoundText.alert(alert.code), systemImage: "exclamationmark.triangle")
                    .font(.footnote)
                    .foregroundStyle(alert.severity == "info" ? DemlemeColor.label2 : DemlemeColor.red)
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
        )
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("e45.vessel.\(row.id)")
    }

    @ViewBuilder
    private var details: some View {
        if let days = row.daysInVessel {
            LabeledContent(UiText.text("tank_round.days"), value: UiText.number(Double(days)))
        }
        if let measurement = row.lastMeasurement {
            LabeledContent(
                UiText.text("tank_round.last_measurement"),
                value: "\(UiText.number(measurement.value)) \(measurement.unit) · \(Self.time(measurement.at))"
            )
        }
        if let task = row.nextTask {
            LabeledContent(
                UiText.text("tank_round.next_task"),
                value: "\(task.name) · \(Self.time(task.plannedEndAt))"
            )
        }
    }

    private static func time(_ date: Date) -> String {
        date.formatted(date: .abbreviated, time: .shortened)
    }
}
