import SwiftUI

/// The two readings of the handoff sheet: the actual OG and the volume into the fermenter.
struct FermentationHandoffReadings: Sendable, Equatable {
    let originalGravity: Double
    let volumeL: Double
}

/// Input errors of the handoff sheet.
enum FermentationHandoffInputError: Error, Equatable, Sendable {
    case invalidOriginalGravity
    case invalidVolume
}

/// Rules of the handoff. This is not a brewing calculation: it checks the step name and the
/// format of the two typed numbers.
enum FermentationHandoffRule {
    /// Accepted range of a specific gravity reading. A bound, not a formula.
    static let gravityBounds: ClosedRange<Double> = 0.9...1.3

    /// Words in the yeast step name, in both catalog locales.
    private static let yeastWords = ["yeast", "maya"]

    /// True when the step name is the yeast step.
    static func isYeastStep(_ name: String) -> Bool {
        let lower = name.lowercased()
        return yeastWords.contains { lower.contains($0) }
    }

    /// The entry point opens only at the yeast step (E04).
    static func canOpen(currentStepName: String?) -> Bool {
        guard let name = currentStepName, !name.isEmpty else { return false }
        return isYeastStep(name)
    }

    /// Reads a typed number. A comma counts as the decimal separator when there is no dot.
    static func number(_ text: String) -> Double? {
        var value = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty else { return nil }
        if value.contains(",") && !value.contains(".") {
            value = value.replacingOccurrences(of: ",", with: ".")
        }
        return Double(value)
    }

    /// Reads the two fields and returns the readings, or the first field error.
    static func readings(
        originalGravityText: String,
        volumeLText: String
    ) -> Result<FermentationHandoffReadings, FermentationHandoffInputError> {
        guard let gravity = number(originalGravityText), gravityBounds.contains(gravity) else {
            return .failure(.invalidOriginalGravity)
        }
        guard let volume = number(volumeLText), volume > 0 else {
            return .failure(.invalidVolume)
        }
        return .success(
            FermentationHandoffReadings(originalGravity: gravity, volumeL: volume)
        )
    }
}

/// E04 (`pane-bd`): the "move to fermentation" sheet at the yeast step. Save writes the actual OG
/// and the volume into the fermenter with `measurement_create` and then moves the batch with
/// `batch_transition`. The sheet has Cancel and Save. There is no server operation for a yeast
/// lot or a sensor, so the sheet has no such field.
struct FermentationHandoffSheet: View {
    /// Runs the two server calls in order. The sheet stays open when it throws.
    let save: (FermentationHandoffReadings) async throws -> Void
    /// Called after a successful save and before the sheet closes.
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var originalGravityText = ""
    @State private var volumeLText = ""
    @State private var isSaving = false
    @State private var errorText: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    field(
                        title: BrewDayText.originalGravity,
                        text: $originalGravityText,
                        identifier: "handoff.original_gravity"
                    )
                    field(
                        title: BrewDayText.fermenterVolume,
                        text: $volumeLText,
                        identifier: "handoff.volume"
                    )
                } header: {
                    Text(BrewDayText.handoffTitle)
                } footer: {
                    Text(BrewDayText.handoffHint)
                }
                if let errorText {
                    Section {
                        Callout(tone: .error, title: errorText)
                            .accessibilityIdentifier("handoff.error")
                    }
                }
            }
            .navigationTitle(BrewDayText.handoff)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(BrewDayText.cancel, role: .cancel) { dismiss() }
                        .disabled(isSaving)
                        .accessibilityIdentifier("handoff.cancel")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(BrewDayText.save) { Task { await submit() } }
                        .disabled(isSaving)
                        .accessibilityIdentifier("handoff.save")
                }
            }
            .interactiveDismissDisabled(isSaving)
        }
    }

    private func field(title: String, text: Binding<String>, identifier: String) -> some View {
        TextField(title, text: text, prompt: Text(title))
            .keyboardType(.decimalPad)
            .disabled(isSaving)
            .accessibilityIdentifier(identifier)
    }

    @MainActor
    private func submit() async {
        switch FermentationHandoffRule.readings(
            originalGravityText: originalGravityText,
            volumeLText: volumeLText
        ) {
        case .failure(let error):
            errorText = BrewDayText.invalidInput(error)
        case .success(let readings):
            errorText = nil
            isSaving = true
            defer { isSaving = false }
            do {
                try await save(readings)
                onSaved()
                dismiss()
            } catch {
                errorText = BrewDayConnection.isOffline(error)
                    ? BrewDayText.handoffOffline
                    : BrewDayText.handoffError
            }
        }
    }
}
