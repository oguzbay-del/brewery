import SwiftUI

struct PhoneEquipmentWizardState: Equatable, Sendable {
    private(set) var step = 0

    mutating func moveNext(fieldCount: Int) {
        step = min(step + 1, max(fieldCount - 1, 0))
    }

    mutating func moveBack() {
        step = max(step - 1, 0)
    }
}

struct PhoneEquipmentWizardText: Equatable, Sendable {
    let title: String
    let nextTitle: String
    let backTitle: String
    let finishTitle: String
}

struct PhoneEquipmentWizardView: View {
    let fields: [PhoneDeliveryField]
    let text: PhoneEquipmentWizardText
    let store: PhoneDeliveryStore

    @State private var wizard = PhoneEquipmentWizardState()
    @State private var values: [String: String]

    init(
        fields: [PhoneDeliveryField],
        text: PhoneEquipmentWizardText,
        store: PhoneDeliveryStore
    ) {
        self.fields = fields
        self.text = text
        self.store = store
        _values = State(
            initialValue: Dictionary(
                uniqueKeysWithValues: fields.map { ($0.id, "") }
            )
        )
    }

    var body: some View {
        Form {
            if let field {
                Section {
                    TextField(
                        field.label,
                        text: Binding(
                            get: { values[field.id] ?? "" },
                            set: { values[field.id] = $0 }
                        ),
                        prompt: Text(field.placeholder)
                    )
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("phone.e29.field.\(field.id)")
                }
            }

            Section {
                if wizard.step > 0 {
                    Button(text.backTitle) {
                        wizard.moveBack()
                    }
                    .accessibilityIdentifier("phone.e29.back")
                }
                Button(isLastStep ? text.finishTitle : text.nextTitle) {
                    if isLastStep {
                        Task {
                            await store.perform(
                                route: PhoneDeliveryRoute(screen: .e29),
                                operation: "equipment_wizard",
                                values: values
                            )
                        }
                    } else {
                        wizard.moveNext(fieldCount: fields.count)
                    }
                }
                .disabled(!currentFieldIsComplete)
                .accessibilityIdentifier("phone.e29.action")
            }
        }
        .navigationTitle(text.title)
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier(PhoneDeliveryScreen.e29.accessibilityIdentifier)
    }

    private var field: PhoneDeliveryField? {
        guard fields.indices.contains(wizard.step) else { return nil }
        return fields[wizard.step]
    }

    private var isLastStep: Bool {
        wizard.step >= max(fields.count - 1, 0)
    }

    private var currentFieldIsComplete: Bool {
        guard let field else { return false }
        return !(values[field.id]?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true)
    }
}
