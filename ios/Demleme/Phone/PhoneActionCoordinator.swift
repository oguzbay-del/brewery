import Foundation
import Observation

/// Runs one compact-screen action at a time and prevents duplicate taps.
@MainActor
@Observable
final class PhoneActionCoordinator {
    private(set) var pendingActionID: String?
    private(set) var errorMessage: String?

    private var pending: PendingConfirmation?

    var pendingConfirmation: PhoneConfirmation? {
        pending?.info
    }

    func run(
        id: String,
        errorText: (any Error) -> String,
        operation: () async throws -> Void
    ) async {
        guard pendingActionID == nil, pending == nil else { return }

        pendingActionID = id
        errorMessage = nil
        await perform(errorText: errorText, operation: operation)
        pendingActionID = nil
    }

    func requestConfirmation(
        id: String,
        title: String,
        message: String,
        errorText: @escaping (any Error) -> String,
        operation: @escaping () async throws -> Void
    ) {
        guard pendingActionID == nil, pending == nil else { return }

        errorMessage = nil
        pending = PendingConfirmation(
            info: PhoneConfirmation(id: id, title: title, message: message),
            errorText: errorText,
            operation: operation
        )
    }

    func confirm() async {
        guard let pending else { return }

        self.pending = nil
        pendingActionID = pending.info.id
        errorMessage = nil
        await perform(errorText: pending.errorText, operation: pending.operation)
        pendingActionID = nil
    }

    func cancelConfirmation() {
        pending = nil
    }

    /// Asks the user to confirm the server suggestion (`batch_calibration_suggestion`). The
    /// server decides whether there is one. The host calls `equipment_update` only after the
    /// user confirms.
    func requestCalibrationAcceptance(
        for screen: PhoneScreenKey,
        suggestion: PhoneCalibrationSuggestion,
        title: String,
        errorText: @escaping (any Error) -> String,
        calibrate: @escaping () async throws -> Void
    ) {
        guard PhoneScreenScope.allows(.acceptCalibration, for: screen),
              suggestion.canSuggest else { return }
        requestConfirmation(
            id: suggestion.id,
            title: title,
            message: suggestion.summary,
            errorText: errorText,
            operation: calibrate
        )
    }

    private func perform(
        errorText: (any Error) -> String,
        operation: () async throws -> Void
    ) async {
        do {
            try await operation()
        } catch {
            errorMessage = errorText(error)
        }
    }
}

struct PhoneConfirmation: Sendable, Equatable {
    let id: String
    let title: String
    let message: String
}

struct PhoneCalibrationSuggestion: Sendable, Equatable {
    let id: String
    let summary: String
    /// `can_suggest` of the server.
    let canSuggest: Bool
}

private struct PendingConfirmation {
    let info: PhoneConfirmation
    let errorText: (any Error) -> String
    let operation: () async throws -> Void
}

enum PhoneActionRole: Sendable, Equatable {
    case normal
    case destructive
}

enum PhoneInputPolicy {
    static func hasText(_ value: String) -> Bool {
        !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}
