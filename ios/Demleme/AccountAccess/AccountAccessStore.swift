import Foundation
import Observation

enum AccountAccessFailure: Equatable, Sendable {
    case unauthenticated(requestID: String?)
    case forbidden(requestID: String?)
    case conflict(requestID: String?)
    case unavailable(requestID: String?)

    init(error: any Error) {
        guard let apiError = APIError.unwrap(error),
              case let .problem(code, _, requestID, _) = apiError else {
            self = .unavailable(requestID: nil)
            return
        }
        switch code {
        case "unauthenticated": self = .unauthenticated(requestID: requestID)
        case "forbidden", "step_up_required": self = .forbidden(requestID: requestID)
        case "conflict", "not_found": self = .conflict(requestID: requestID)
        default: self = .unavailable(requestID: requestID)
        }
    }
}

@MainActor
@Observable
final class AccountAccessStore {
    private let service: AccountAccessService
    private(set) var identities: [AccountIdentity] = []
    private(set) var passkeys: [AccountPasskey] = []
    private(set) var linkResult: EmailLinkResult?
    private(set) var signInResult: EmailSignInResult?
    private(set) var failure: AccountAccessFailure?
    private(set) var isLoading = false
    private(set) var isSaving = false

    init(service: AccountAccessService) {
        self.service = service
    }

    func loadMethods() async {
        isLoading = true
        failure = nil
        do {
            identities = try await service.listIdentities()
            passkeys = try await service.listPasskeys()
        } catch {
            failure = AccountAccessFailure(error: error)
        }
        isLoading = false
    }

    func startEmailLink(email: String) async -> Bool {
        let normalized = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !isSaving, Self.isValidEmail(normalized) else { return false }
        return await save {
            self.linkResult = try await self.service.startEmailLink(email: normalized)
        }
    }

    func verifyEmailLink(token: String, deviceName: String? = nil) async -> Bool {
        guard !isSaving, !token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return false
        }
        return await save {
            self.signInResult = try await self.service.verifyEmailLink(
                token: token,
                deviceName: deviceName
            )
        }
    }

    func unlink(_ identity: AccountIdentity) async -> Bool {
        guard !isSaving, identities.count > 1 else { return false }
        return await save {
            try await self.service.unlinkIdentity(id: identity.id)
            self.identities.removeAll { $0.id == identity.id }
        }
    }

    func delete(_ passkey: AccountPasskey) async -> Bool {
        guard !isSaving else { return false }
        return await save {
            try await self.service.deletePasskey(id: passkey.id)
            self.passkeys.removeAll { $0.id == passkey.id }
        }
    }

    static func isValidEmail(_ value: String) -> Bool {
        let normalized = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let parts = normalized.split(separator: "@", omittingEmptySubsequences: false)
        return normalized.count <= 320 && parts.count == 2 && !parts[0].isEmpty && parts[1].contains(".")
    }

    private func save(_ operation: () async throws -> Void) async -> Bool {
        isSaving = true
        failure = nil
        do {
            try await operation()
            isSaving = false
            return true
        } catch {
            failure = AccountAccessFailure(error: error)
            isSaving = false
            return false
        }
    }
}
