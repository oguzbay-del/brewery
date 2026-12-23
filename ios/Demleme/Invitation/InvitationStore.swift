import Foundation
import Observation

@MainActor
@Observable
final class InvitationStore {
    private let service: InvitationService
    private(set) var acceptance: InvitationAcceptance?
    private(set) var failure: AccountAccessFailure?
    private(set) var isAccepting = false
    private(set) var details: InvitationDetails?
    private(set) var previewFailure: AccountAccessFailure?
    private(set) var isLoadingPreview = false
    /// True when the server says that the invitation is expired, used or not valid.
    /// The app does not compare the expiry time with the device clock.
    private(set) var isExpired = false

    init(service: InvitationService) {
        self.service = service
    }

    func loadPreview(token: String) async {
        let normalized = token.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !normalized.isEmpty else { return }
        isLoadingPreview = true
        details = nil
        previewFailure = nil
        isExpired = false
        do {
            let loaded = try await service.preview(token: normalized)
            details = loaded
            isExpired = loaded.status == "expired"
        } catch {
            if APIError.unwrap(error)?.status == 404 {
                isExpired = true
            } else {
                previewFailure = AccountAccessFailure(error: error)
            }
        }
        isLoadingPreview = false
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
