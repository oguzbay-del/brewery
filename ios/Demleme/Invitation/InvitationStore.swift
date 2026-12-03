import Foundation
import Observation

@MainActor
@Observable
final class InvitationStore {
    private let service: InvitationService
    private(set) var acceptance: InvitationAcceptance?
    private(set) var failure: AccountAccessFailure?
    private(set) var isAccepting = false

    init(service: InvitationService) {
        self.service = service
    }

    func accept(token: String) async -> Bool {
        let normalized = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !isAccepting, !normalized.isEmpty else { return false }
        isAccepting = true
        failure = nil
        do {
            acceptance = try await service.accept(token: normalized)
            isAccepting = false
            return true
        } catch {
            failure = AccountAccessFailure(error: error)
            isAccepting = false
            return false
        }
    }
}
