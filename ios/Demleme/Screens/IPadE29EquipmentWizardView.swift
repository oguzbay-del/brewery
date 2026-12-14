import Foundation
import SwiftUI

@MainActor
struct IPadE29EquipmentWizardView: View {
    @State private var store: IPadE29EquipmentWizardStore
    @State private var answers: [String: String] = [:]

    private let equipmentID: String?

    init(
        service: any IPadE29EquipmentWizardService,
        equipmentID: String? = nil
    ) {
        _store = State(initialValue: IPadE29EquipmentWizardStore(service: service))
        self.equipmentID = equipmentID
    }

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e29.title", fallback: ""),
            accessibilityID: "screen.e29"
        ) {
            if store.permissionDenied {
                StateView(
                    kind: .permission,
                    title: text("e29.permission.title"),
                    message: text("e29.permission.message")
                )
            } else {
                content
            }
        }
        .task {
            await store.load(equipmentID: equipmentID)
        }
    }

    @ViewBuilder
    private var content: some View {
        switch store.state {
        case .loading:
            StateView(
                kind: .loading,
                title: text("e29.loading.title")
            )
        case .empty:
            StateView(
                kind: .empty,
                title: text("e29.empty.title"),
                message: text("e29.empty.message"),
                actionTitle: text("e29.start.action"),
                action: { store.begin() }
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: text("e29.failed.title"),
                message: requestID ?? text("e29.failed.message")
            )
        case let .ready(content):
            ready(content)
        }
    }

    @ViewBuilder
    private func ready(_ content: IPadE29EquipmentWizardContent) -> some View {
        if let equipment = content.equipment {
            equipmentSummary(equipment)
        } else {
            wizard(content.questions)
        }
    }

    private func equipmentSummary(_ equipment: IPadE29EquipmentSummary) -> some View {
        var fields: [DeliveryLabelValue] = [
            DeliveryLabelValue(
                id: "name",
                label: DeliveryText(key: "e29.equipment.name", fallback: ""),
                value: equipment.name
            ),
            DeliveryLabelValue(
                id: "kind",
                label: DeliveryText(key: "e29.equipment.kind", fallback: ""),
                value: equipment.kind
            ),
        ]
        if let capacityL = equipment.capacityL {
            fields.append(
                DeliveryLabelValue(
                    id: "capacity",
                    label: DeliveryText(key: "e29.equipment.capacity", fallback: ""),
                    value: capacityL.formatted(.number.precision(.fractionLength(0...1))),
                    unit: "L"
                )
            )
        }
        return DeliveryFieldGrid(fields: fields)
    }

    private func wizard(_ questions: [IPadE29EquipmentQuestion]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            ForEach(questions) { question in
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(text(question.catalogKey))
                        .font(.headline)
                    TextField(
                        "",
                        text: Binding(
                            get: { answers[question.id] ?? "" },
                            set: { answers[question.id] = $0 }
                        )
                    )
                    .textFieldStyle(.roundedBorder)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("e29.question.\(question.id)")
                }
            }

            Button(text("e29.submit.action")) {
                Task {
                    await store.submit(answers: answers)
                }
            }
            .buttonStyle(.borderedProminent)
            .disabled(!isComplete(questions))
            .accessibilityIdentifier("e29.submit")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func isComplete(_ questions: [IPadE29EquipmentQuestion]) -> Bool {
        questions.allSatisfy { question in
            let value = answers[question.id] ?? ""
            return !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
    }

    private func text(_ key: String) -> String {
        DeliveryText(key: key, fallback: "").localized()
    }
}
