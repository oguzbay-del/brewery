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
    let submittingMessage: String
    let errorMessage: String
    let recipes: [PhoneQuickBatchRecipeOption]
    let startAction: PhoneCompactAction
}

extension PhoneQuickBatchPresentation {
    /// The recipe version ID that the picker selects.
    ///
    /// The form keeps `current` when it is still in the list. When the list changes
    /// and `current` is absent, the form selects the first recipe. An empty list
    /// selects nothing.
    func resolvedSelection(current: String) -> String {
        if recipes.contains(where: { $0.id == current }) {
            return current
        }
        return recipes.first?.id ?? ""
    }
}

/// Submission state for the quick batch form.
///
/// The state prevents a second `batch_create` call while the first call is in flight.
struct PhoneQuickBatchSubmitState: Sendable, Equatable {
    private(set) var isSubmitting: Bool = false
    private(set) var hasFailed: Bool = false

    /// A start is permitted only when no call is in flight.
    var canStart: Bool { !isSubmitting }

    /// Start a submission. Return `false` when a call is already in flight.
    @discardableResult
    mutating func begin() -> Bool {
        guard !isSubmitting else { return false }
        isSubmitting = true
        hasFailed = false
        return true
    }

    /// End a submission that returned no error.
    mutating func succeed() {
        isSubmitting = false
    }

    /// End a submission that returned an error.
    mutating func fail() {
        isSubmitting = false
        hasFailed = true
    }
}

/// Compact phone adapter for E46.
///
/// The form has one recipe picker and one start button. The view does not compute
/// a recipe value. The caller uses the selected recipe version ID in
/// `batch_create`, and the server computes all values.
struct PhoneQuickBatchView: View {
    let presentation: PhoneQuickBatchPresentation
    let start: (String) async throws -> Void

    @State private var selectedRecipeId: String
    @State private var submission = PhoneQuickBatchSubmitState()

    init(
        presentation: PhoneQuickBatchPresentation,
        start: @escaping (String) async throws -> Void
    ) {
        self.presentation = presentation
        self.start = start
        _selectedRecipeId = State(initialValue: presentation.recipes.first?.id ?? "")
    }

    private var rootID: String { "phone.\(presentation.screen.rawValue)" }

    private var isStartPermitted: Bool {
        PhoneScreenScope.allows(presentation.startAction.capability, for: presentation.screen)
    }

    private var canStart: Bool {
        isStartPermitted && !selectedRecipeId.isEmpty && submission.canStart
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
                        submit()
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

                    if submission.isSubmitting {
                        HStack(spacing: 8) {
                            ProgressView(UiText.text("daily.loading"))
                            Text(presentation.submittingMessage)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityIdentifier("\(rootID).submitting")
                    }

                    if submission.hasFailed {
                        Text(presentation.errorMessage)
                            .foregroundStyle(.red)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityIdentifier("\(rootID).error")
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(presentation.title)
        .accessibilityIdentifier(rootID)
        .onChange(of: presentation.recipes) { _, _ in
            selectedRecipeId = presentation.resolvedSelection(current: selectedRecipeId)
        }
    }

    private func submit() {
        guard canStart else { return }
        guard submission.begin() else { return }
        let recipeVersionId = selectedRecipeId
        Task { @MainActor in
            do {
                try await start(recipeVersionId)
                submission.succeed()
            } catch {
                submission.fail()
            }
        }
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
                submittingMessage: "Starting the batch.",
                errorMessage: "The batch did not start. Try again.",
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
