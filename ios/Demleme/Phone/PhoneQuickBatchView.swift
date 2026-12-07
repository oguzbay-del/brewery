import SwiftUI

/// One recipe version that the quick batch form can start.
struct PhoneQuickBatchRecipeOption: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
}

/// Data and text for the E46 quick batch form.
///
/// The caller does these steps:
///
/// 1. Read the recipe version list.
/// 2. Put every user-visible text from the iOS text catalog into this value.
/// 3. Send the selected recipe version ID to `batch_create`.
///
/// This value has no recipe value and no formula. The server computes all values.
struct PhoneQuickBatchPresentation: Sendable, Equatable {
    let screen: PhoneScreenKey
    let title: String
    let recipePickerLabel: String
    let emptyMessage: String
    let recipes: [PhoneQuickBatchRecipeOption]
    let startAction: PhoneCompactAction
}

/// Compact phone adapter for E46.
///
/// The form has one recipe picker and one start button. The view does not compute
/// a recipe value. The caller uses the selected recipe version ID in
/// `batch_create`, and the server computes all values.
struct PhoneQuickBatchView: View {
    let presentation: PhoneQuickBatchPresentation
    let start: (String) -> Void

    @State private var selectedRecipeId: String

    init(presentation: PhoneQuickBatchPresentation, start: @escaping (String) -> Void) {
        self.presentation = presentation
        self.start = start
        _selectedRecipeId = State(initialValue: presentation.recipes.first?.id ?? "")
    }

    private var rootID: String { "phone.\(presentation.screen.rawValue)" }

    private var isStartPermitted: Bool {
        PhoneScreenScope.allows(presentation.startAction.capability, for: presentation.screen)
    }

    private var canStart: Bool {
        isStartPermitted && !selectedRecipeId.isEmpty
    }

    var body: some View {
        List {
            Section {
                if presentation.recipes.isEmpty {
                    Text(presentation.emptyMessage)
                        .foregroundStyle(DemlemeColor.label2)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("\(rootID).empty")
                } else {
                    Picker(selection: $selectedRecipeId) {
                        ForEach(presentation.recipes) { recipe in
                            Text(recipe.title).tag(recipe.id)
                        }
                    } label: {
                        Text(presentation.recipePickerLabel)
                    }
                    .pickerStyle(.menu)
                    .accessibilityIdentifier("\(rootID).recipe")
                }
            }

            if isStartPermitted {
                Section {
                    Button {
                        start(selectedRecipeId)
                    } label: {
                        Text(presentation.startAction.title)
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .center)
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .disabled(!canStart)
                    .accessibilityIdentifier("\(rootID).start")
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(presentation.title)
        .accessibilityIdentifier(rootID)
    }
}

#if DEBUG
#Preview("iPhone E46 quick batch · EN") {
    NavigationStack {
        PhoneQuickBatchView(
            presentation: PhoneQuickBatchPresentation(
                screen: .e46,
                title: "Quick batch",
                recipePickerLabel: "Recipe version",
                emptyMessage: "No recipe version is available.",
                recipes: [
                    PhoneQuickBatchRecipeOption(id: "rv-1", title: "Pale ale v3"),
                    PhoneQuickBatchRecipeOption(id: "rv-2", title: "Wheat v1"),
                ],
                startAction: PhoneCompactAction(
                    id: "start",
                    title: "Start batch",
                    systemImage: "play.fill",
                    capability: .startBatch
                )
            ),
            start: { _ in }
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
