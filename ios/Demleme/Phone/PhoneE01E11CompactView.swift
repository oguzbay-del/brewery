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

extension PhoneE01E11Presentation {
    /// Read-only production board for the compact phone screen.
    /// The server sends the board data. This screen has no edit action.
    static func productionBoard(title: String, rows: [PhoneE01E11Field]) -> Self {
        Self(screen: .e09, title: title, fields: rows, actions: [])
    }

    /// Personal settings for E08 on the phone.
    ///
    /// The presentation has the notifications row, the appearance row and the two actions
    /// of `PhoneE01E11Key.e08.allowedActions`. No workspace row is in it.
    /// Workspace settings stay on iPad and web. The caller supplies the visible text
    /// from the shared catalog.
    static func personalSettings(
        title: String,
        notifications: PhoneE01E11Field,
        appearance: PhoneE01E11Field,
        notificationsActionLabel: String,
        appearanceActionLabel: String
    ) -> PhoneE01E11Presentation {
        PhoneE01E11Presentation(
            screen: .e08,
            title: title,
            fields: [notifications, appearance],
            actions: [
                PhoneE01E11ActionItem(action: .changeAppearance, label: appearanceActionLabel),
                PhoneE01E11ActionItem(action: .manageNotifications, label: notificationsActionLabel),
            ]
        )
    }
}

/// Compact phone adapter for shared E01-E11 feature presentations.
struct PhoneE01E11CompactView: View {
    let presentation: PhoneE01E11Presentation
    let mode: PhoneE01E11Mode
    let perform: (PhoneE01E11Action) -> Void
    let quickBatch: PhoneQuickBatchPresentation?
    let startQuickBatch: ((String) async throws -> Void)?

    init(
        presentation: PhoneE01E11Presentation,
        mode: PhoneE01E11Mode,
        perform: @escaping (PhoneE01E11Action) -> Void,
        quickBatch: PhoneQuickBatchPresentation? = nil,
        startQuickBatch: ((String) async throws -> Void)? = nil
    ) {
        self.presentation = presentation
        self.mode = mode
        self.perform = perform
        self.quickBatch = quickBatch
        self.startQuickBatch = startQuickBatch
    }

    private var rootID: String { "phone.\(presentation.screen.rawValue)" }

    /// Action rows that the list shows.
    ///
    /// A read-only screen (E03 boil program) shows no action row. The guard holds
    /// even when the caller sends action items for that screen.
    private var visibleActions: [PhoneE01E11ActionItem] {
        let scope = presentation.screen.scope(in: mode)
        guard scope != .unavailable, scope != .readOnly else { return [] }
        return presentation.allowedActions(in: mode)
    }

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

            let actions = visibleActions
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

            if presentation.screen == .e01, let quickBatch {
                Section {
                    NavigationLink {
                        PhoneQuickBatchView(
                            presentation: quickBatch,
                            start: { recipeVersionID in
                                guard let startQuickBatch else { return }
                                try await startQuickBatch(recipeVersionID)
                            }
                        )
                    } label: {
                        Text(quickBatch.title)
                    }
                    .accessibilityIdentifier("\(rootID).quickbatch")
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
            perform: { _ in },
            quickBatch: PhoneQuickBatchPresentation(
                screen: .e46,
                title: "Quick batch",
                recipePickerLabel: "Recipe version",
                emptyMessage: "No recipe version is available.",
                submittingMessage: "Starting the batch.",
                errorMessage: "The batch did not start.",
                recipes: [
                    PhoneQuickBatchRecipeOption(id: "rv-1", title: "Pale ale v3"),
                ],
                startAction: PhoneCompactAction(
                    id: "start",
                    title: "Start batch",
                    systemImage: "play.fill",
                    capability: .startBatch
                )
            ),
            startQuickBatch: { _ in }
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

#Preview("Phone E05 paper scan · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: PhoneE01E11Presentation(
                screen: .e05,
                title: "Paper scan",
                fields: [
                    PhoneE01E11Field(id: "document", label: "Document", value: "Receipt photo"),
                    PhoneE01E11Field(id: "status", label: "Status", value: "Waiting for review"),
                ],
                actions: [
                    PhoneE01E11ActionItem(action: .scanDocument, label: "Scan document"),
                    PhoneE01E11ActionItem(action: .completeStep, label: "Complete step"),
                    PhoneE01E11ActionItem(action: .receiveStock, label: "Receive stock"),
                ]
            ),
            mode: .home,
            perform: { _ in }
        )
    }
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

#Preview("Phone E11 · recipes and batches · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: PhoneE01E11Presentation(
                screen: .e11,
                title: "Recipes and batches",
                fields: [
                    PhoneE01E11Field(id: "recipe.ipa", label: "Recipe", value: "American IPA"),
                    PhoneE01E11Field(id: "recipe.pilsner", label: "Recipe", value: "Pilsner"),
                    PhoneE01E11Field(id: "batch.12", label: "Batch", value: "Batch #12"),
                ],
                actions: [
                    PhoneE01E11ActionItem(action: .search, label: "Search"),
                ]
            ),
            mode: .home,
            perform: { _ in }
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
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

#Preview("Phone E09 · İşletme · read-only") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: .productionBoard(
                title: "Production board",
                rows: [
                    PhoneE01E11Field(id: "vessels", label: "Vessels", value: "4"),
                    PhoneE01E11Field(id: "batches", label: "Batches", value: "2"),
                ]
            ),
            mode: .business,
            perform: { _ in }
        )
    }
}

#Preview("Phone E08 personal settings · EN") {
    NavigationStack {
        PhoneE01E11CompactView(
            presentation: .personalSettings(
                title: "Settings",
                notifications: PhoneE01E11Field(
                    id: "notifications",
                    label: "Notifications",
                    value: "On"
                ),
                appearance: PhoneE01E11Field(
                    id: "appearance",
                    label: "Appearance",
                    value: "System"
                ),
                notificationsActionLabel: "Manage notifications",
                appearanceActionLabel: "Change appearance"
            ),
            mode: .home,
            perform: { _ in }
        )
    }
    .accessibilityIdentifier("phone.e08.preview")
}
#endif
