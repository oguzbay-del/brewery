import Foundation
import SwiftUI

@MainActor
struct IPadE29EquipmentWizardView: View {
    @State private var store: IPadE29EquipmentWizardStore
    @State private var form = IPadE29EquipmentForm()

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
            title: DeliveryText(key: "e29.title", fallback: "Equipment Wizard"),
            accessibilityID: "screen.e29"
        ) {
            if store.permissionDenied {
                StateView(
                    kind: .permission,
                    title: text("e29.permission.title", "No access"),
                    message: text(
                        "e29.permission.message",
                        "You do not have permission to create equipment profiles."
                    )
                )
            } else {
                content
            }
        }
        .task {
            await store.load(equipmentID: equipmentID)
        }
        .newRetryDraft("equipment_wizard")
    }

    @ViewBuilder
    private var content: some View {
        switch store.state {
        case .loading:
            StateView(kind: .loading, title: text("e29.loading.title", "Loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: text("e29.empty.title", "No equipment profile"),
                message: text("e29.empty.message", "Answer a few questions to create one."),
                actionTitle: text("e29.start.action", "Start"),
                action: { store.begin() }
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: text("e29.failed.title", "Could not complete the request"),
                message: requestID ?? text("e29.failed.message", "Try again.")
            )
        case let .ready(content):
            if let equipment = content.equipment {
                equipmentSummary(equipment)
            } else {
                wizard
            }
        }
    }

    private func equipmentSummary(_ equipment: IPadE29EquipmentSummary) -> some View {
        var fields = [
            field("name", "e29.equipment.name", "Name", equipment.name, nil)
        ]
        let numbers = [
            NumberField(id: "batch", key: "e29.equipment.batch_volume", fallback: "Batch volume",
                        value: equipment.batchVolumeL, unit: "L"),
            NumberField(id: "efficiency", key: "e29.equipment.efficiency", fallback: "Efficiency",
                        value: equipment.efficiencyPct, unit: "%"),
            NumberField(id: "boilVolume", key: "e29.equipment.boil_volume", fallback: "Boil volume",
                        value: equipment.boilVolumeL, unit: "L"),
            NumberField(id: "boilTime", key: "e29.equipment.boil_time", fallback: "Boil time",
                        value: equipment.boilTimeMin, unit: "min"),
        ]
        for item in numbers {
            guard let value = item.value else { continue }
            fields.append(
                field(
                    item.id, item.key, item.fallback,
                    value.formatted(.number.precision(.fractionLength(0...1))), item.unit
                )
            )
        }
        return DeliveryFieldGrid(fields: fields)
    }

    private func field(
        _ id: String,
        _ key: String,
        _ fallback: String,
        _ value: String,
        _ unit: String?
    ) -> DeliveryLabelValue {
        DeliveryLabelValue(
            id: id,
            label: DeliveryText(key: key, fallback: fallback),
            value: value,
            unit: unit
        )
    }

    private var wizard: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            Picker(text("e29.input.method", "Method"), selection: $form.method) {
                ForEach(IPadE29EquipmentMethod.allCases) { method in
                    Text(methodTitle(method)).tag(method)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("e29.input.method")
            input("batch_volume_l", "Batch volume (L)", $form.batchVolume)
            input("kettle_volume_l", "Kettle volume (L)", $form.kettleVolume)
            input("name", "Name (optional)", $form.name)
            input("efficiency_pct", "Efficiency % (optional)", $form.efficiency)
            Button(text("e29.submit.action", "Create")) {
                guard let request = form.request else { return }
                Task { await store.submit(request) }
            }
            .buttonStyle(.borderedProminent)
            .disabled(form.request == nil)
            .accessibilityIdentifier("e29.submit")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func input(_ id: String, _ fallback: String, _ binding: Binding<String>) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(text("e29.input.\(id)", fallback))
                .font(.headline)
            TextField("", text: binding)
                .textFieldStyle(.roundedBorder)
                .autocorrectionDisabled()
                .accessibilityIdentifier("e29.input.\(id)")
        }
    }

    private func methodTitle(_ method: IPadE29EquipmentMethod) -> String {
        switch method {
        case .allGrain: text("e29.method.all_grain", "All grain")
        case .biab: text("e29.method.biab", "BIAB")
        case .extract: text("e29.method.extract", "Extract")
        }
    }

    private func text(_ key: String, _ fallback: String) -> String {
        DeliveryText(key: key, fallback: fallback).localized()
    }
}

private struct NumberField {
    let id: String
    let key: String
    let fallback: String
    let value: Double?
    let unit: String
}
