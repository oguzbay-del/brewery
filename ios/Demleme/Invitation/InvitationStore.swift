import Foundation
import Observation

/// The state of the shared-device PIN step.
enum InvitationPinState: Equatable, Sendable {
    case idle
    /// Not exactly six digits. Nothing was sent.
    case invalid
    case saving
    case saved
    case denied
    /// No answer or a server error. The typed PIN stays for another try.
    case failed

    /// True when the typed PIN must leave the field: it is saved, or this user cannot save it.
    var clearsPin: Bool { self == .saved || self == .denied }
}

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
    private(set) var pinState: InvitationPinState = .idle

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

    /// Six ASCII digits, the rule of the server.
    static func isValidPin(_ pin: String) -> Bool {
        pin.count == 6 && pin.allSatisfy { $0.isASCII && $0.isNumber }
    }

    /// Saves the PIN in the workspace of the accepted invitation.
    func savePin(_ pin: String) async {
        guard let workspaceID = acceptance?.workspaceID, pinState != .saving else { return }
        guard Self.isValidPin(pin) else {
            pinState = .invalid
            return
        }
        pinState = .saving
        do {
            try await service.setPin(pin, workspaceID: workspaceID)
            pinState = .saved
        } catch {
            let status = APIError.unwrap(error)?.status
            pinState = status == 401 || status == 403 ? .denied : .failed
        }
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
