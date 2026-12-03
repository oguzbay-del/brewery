import Foundation
import Observation

/// Runs one compact-screen action at a time and prevents duplicate taps.
@MainActor
@Observable
final class PhoneActionCoordinator {
    private(set) var pendingActionID: String?
    private(set) var errorMessage: String?

    func run(
        id: String,
        errorText: (any Error) -> String,
        operation: () async throws -> Void
    ) async {
        guard pendingActionID == nil else { return }

        pendingActionID = id
        errorMessage = nil
        do {
            try await operation()
        } catch {
            errorMessage = errorText(error)
        }
        pendingActionID = nil
    }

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
