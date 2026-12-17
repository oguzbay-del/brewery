import SwiftUI

struct PhoneE01E11Field: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let value: String
}

struct PhoneE01E11ActionItem: Identifiable, Equatable, Sendable {
    let action: PhoneE01E11Action
    let label: String

    var id: String { action.rawValue }
}

struct PhoneE01E11Presentation: Equatable, Sendable {
    let screen: PhoneE01E11Key
    let title: String
    let fields: [PhoneE01E11Field]
    let actions: [PhoneE01E11ActionItem]

    func allowedActions(in mode: PhoneE01E11Mode) -> [PhoneE01E11ActionItem] {
        guard screen.scope(in: mode) != .unavailable else { return [] }
        return actions.filter { screen.allowedActions.contains($0.action) }
    }
}

/// Compact phone adapter for shared E01-E11 feature presentations.
struct PhoneE01E11CompactView: View {
    let presentation: PhoneE01E11Presentation
    let mode: PhoneE01E11Mode
    let perform: (PhoneE01E11Action) -> Void

    private var rootID: String { "phone.\(presentation.screen.rawValue)" }

    var body: some View {
        List {
            if presentation.fields.isEmpty {
                Text(presentation.title)
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                Section {
                    ForEach(presentation.fields) { field in
                        LabeledContent(field.label) {
                            Text(field.value)
                                .multilineTextAlignment(.trailing)
                        }
                        .accessibilityIdentifier("\(rootID).field.\(field.id)")
                    }
                }
            }

            let actions = presentation.allowedActions(in: mode)
            if !actions.isEmpty {
                Section {
                    ForEach(actions) { item in
                        Button(item.label) {
                            perform(item.action)
                        }
                        .accessibilityIdentifier("\(rootID).action.\(item.action.rawValue)")
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(presentation.title)
        .accessibilityIdentifier(rootID)
    }
}

#if DEBUG
#Preview("Phone E01 compact · Home · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: PhoneE01E11Presentation(
                screen: .e01,
                title: "Recipe wizard",
                fields: [
                    PhoneE01E11Field(id: "style", label: "Style", value: "American IPA"),
                ],
                actions: [
                    PhoneE01E11ActionItem(action: .startRecipeWizard, label: "Create recipe"),
                    PhoneE01E11ActionItem(action: .startBatch, label: "Start batch"),
                    PhoneE01E11ActionItem(action: .receiveStock, label: "Receive stock"),
                ]
            ),
            mode: .home,
            perform: { _ in }
        )
    }
}

#Preview("Phone E04 brew day · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: PhoneE01E11Presentation(
                screen: .e04,
                title: "Brew day",
                fields: [
                    PhoneE01E11Field(id: "status", label: "Status", value: "Boil"),
                ],
                actions: [
                    PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
                    PhoneE01E11ActionItem(action: .recordMeasurement, label: "Record measurement"),
                    // E04 keeps only the brew day actions (#1271). The compact
                    // adapter removes this action. Batch planning is iPad and web work.
                    PhoneE01E11ActionItem(action: .startBatch, label: "Start batch"),
                ]
            ),
            mode: .home,
            perform: { _ in }
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}

#Preview("Phone E04 brew day · Business · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: PhoneE01E11Presentation(
                screen: .e04,
                title: "Brew day",
                fields: [
                    PhoneE01E11Field(id: "status", label: "Status", value: "Boil"),
                ],
                actions: [
                    PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
                    PhoneE01E11ActionItem(action: .recordMeasurement, label: "Record measurement"),
                ]
            ),
            mode: .business,
            perform: { _ in }
        )
    }
}

#Preview("Phone E06 · fermentation read-only · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: PhoneE01E11Presentation(
                screen: .e06,
                title: "Fermentation",
                fields: [
                    PhoneE01E11Field(id: "gravity", label: "Gravity", value: "1.012"),
                    PhoneE01E11Field(id: "temperature", label: "Temperature", value: "18 °C"),
                ],
                actions: [
                    // E06 is read-only. The compact adapter removes this action.
                    PhoneE01E11ActionItem(
                        action: .recordMeasurement,
                        label: "Record measurement"
                    ),
                    PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
                ]
            ),
            mode: .home,
            perform: { _ in }
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
