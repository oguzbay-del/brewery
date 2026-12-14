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

/// Action labels for the E07 stock and shopping presentation.
struct PhoneE07ActionLabels: Equatable, Sendable {
    let receive: String
    let count: String
    let toggle: String
}

extension PhoneE01E11Presentation {
    /// E07 on iPhone: the stock totals and the shopping list.
    ///
    /// The server sends the field values. This adapter does not calculate an amount.
    /// The caller supplies the labels from the text catalog. Field ids must be unique.
    static func stockAndShopping(
        title: String,
        stockTotals: [PhoneE01E11Field],
        shoppingItems: [PhoneE01E11Field],
        labels: PhoneE07ActionLabels
    ) -> PhoneE01E11Presentation {
        PhoneE01E11Presentation(
            screen: .e07,
            title: title,
            fields: stockTotals + shoppingItems,
            actions: [
                PhoneE01E11ActionItem(action: .receiveStock, label: labels.receive),
                PhoneE01E11ActionItem(action: .countStock, label: labels.count),
                PhoneE01E11ActionItem(action: .toggleShoppingItem, label: labels.toggle),
            ]
        )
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
#Preview("Phone E01-E11 compact · EN") {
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
                    PhoneE01E11ActionItem(action: .startRecipeWizard, label: "Create recipe"),
                ]
            ),
            mode: .home,
            perform: { _ in }
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}

#Preview("Phone E07 stock and shopping · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: .stockAndShopping(
                title: "Stock and shopping",
                stockTotals: [
                    PhoneE01E11Field(id: "stock.total", label: "Stock", value: "18 L"),
                ],
                shoppingItems: [
                    PhoneE01E11Field(id: "shopping.1", label: "Pale malt", value: "5 kg"),
                    PhoneE01E11Field(id: "shopping.2", label: "Cascade", value: "100 g"),
                ],
                labels: PhoneE07ActionLabels(
                    receive: "Receive stock",
                    count: "Count stock",
                    toggle: "Toggle item"
                )
            ),
            mode: .home,
            perform: { _ in }
        )
    }
}
#endif
