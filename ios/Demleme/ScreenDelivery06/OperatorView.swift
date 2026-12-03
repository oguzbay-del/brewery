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
}

struct OperatorScreenModel: Sendable, Equatable {
    let operatorName: String
    let alerts: [OperatorAlert]
    let tanks: [OperatorTank]
}

struct OperatorView: View {
    let model: OperatorScreenModel
    let copy: Copy
    let acknowledge: (OperatorAlert) -> Void
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    struct Copy: Sendable {
        let title = DeliveryText(key: "operator.title", fallback: "Operator view")
        let alerts = DeliveryText(key: "operator.alerts", fallback: "Alerts")
        let acknowledge = DeliveryText(key: "operator.acknowledge", fallback: "Acknowledge")
        let acknowledged = DeliveryText(key: "operator.acknowledged", fallback: "Acknowledged")
        let tanks = DeliveryText(key: "operator.tanks", fallback: "Production")
        let priorityLabel = DeliveryText(key: "operator.priority", fallback: "Priority")
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e55") {
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                    Text(model.operatorName)
                        .font(.headline)
                        .foregroundStyle(DemlemeColor.hpInk2)
                    alertList
                    tankGrid
                }
            }
            .scrollIndicators(.visible)
        }
        .background(DemlemeColor.hpBg)
    }

    private var alertList: some View {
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

    private var tankGrid: some View {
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
                    OperatorTankCard(tank: tank, priorityLabel: copy.priorityLabel.localized())
                }
            }
        }
    }
}

private struct OperatorTankCard: View {
    let tank: OperatorTank
    let priorityLabel: String

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(tank.vessel)
                        .font(.caption.weight(.semibold))
                    Text(tank.batch)
                        .font(.headline)
                    Text(tank.stage)
                        .font(.subheadline)
                }
                Spacer(minLength: 0)
                if let priority = tank.alertPriority {
                    AlarmMark(
                        priority: priority,
                        accessibilityText: "\(priorityLabel) \(AlarmMark.clamped(priority))"
                    )
                }
            }
            DeliveryFieldGrid(fields: tank.values)
            if let task = tank.task {
                Text(task)
                    .font(.footnote.weight(.semibold))
                    .padding(DemlemeMetric.space2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(DemlemeColor.hpBand)
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DemlemeColor.hpTile)
        .foregroundStyle(DemlemeColor.hpInk)
        .clipShape(RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("e55.tank.\(tank.id)")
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
                ]
            ),
            copy: .init(),
            acknowledge: { _ in }
        )
    }
    .preferredColorScheme(.light)
}
#endif
