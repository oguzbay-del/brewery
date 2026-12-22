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
        // The server returns `unauthenticated` (field issue `invalid_or_expired`) for an
        // expired or used email link. The user requests a new link.
        case "unauthenticated":
            self = .unauthenticated(requestID: requestID)
        case "forbidden", "step_up_required":
            self = .forbidden(requestID: requestID)
        case "conflict", "not_found":
            self = .conflict(requestID: requestID)
        default:
            self = .unavailable(requestID: requestID)
        }
    }
}

/// One signed-in session that the account screen shows.
struct AccountSessionSummary: Identifiable, Equatable, Sendable {
    let id: UUID
    let deviceName: String
    let lastSeenAt: Date
    let isCurrent: Bool
}

/// Session operations for `me_sessions_list` and `me_session_revoke`.
protocol AccountSessionService: Sendable {
    func listSessions() async throws -> [AccountSessionSummary]
    func revokeSession(id: UUID) async throws
}

@MainActor
@Observable
final class AccountAccessStore {
    private let service: AccountAccessService
    private let sessionService: (any AccountSessionService)?
    private let tokenStore: any SessionTokenStore
    private(set) var identities: [AccountIdentity] = []
    private(set) var passkeys: [AccountPasskey] = []
    private(set) var sessions: [AccountSessionSummary] = []
    private(set) var linkResult: EmailLinkResult?
    private(set) var signInResult: EmailSignInResult?
    private(set) var failure: AccountAccessFailure?
    private(set) var isLoading = false
    private(set) var isSaving = false
    private(set) var isSignedOut = false
    /// Raw nonce for the next Sign in with Apple request. Single use, valid 10 minutes.
    private(set) var appleNonce: String?
    /// True when the Apple ceremony or the Apple sign-in call failed (not a user cancel).
    private(set) var appleSignInFailed = false
    /// True while the store sends an e-mail link token from a universal link.
    private(set) var isVerifyingLink = false

    init(
        service: AccountAccessService,
        sessionService: (any AccountSessionService)? = nil,
        tokenStore: any SessionTokenStore = KeychainSessionTokenStore.shared
    ) {
        self.service = service
        self.sessionService = sessionService
        self.tokenStore = tokenStore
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

    func loadSessions() async {
        guard let sessionService else { return }
        isLoading = true
        failure = nil
        do {
            sessions = try await sessionService.listSessions()
        } catch {
            failure = AccountAccessFailure(error: error)
        }
        isLoading = false
    }

    /// Loads only the data the visible sections need. Used by first load and by Retry.
    func reload(sections: Set<AccountAccessSection>) async {
        if sections.contains(where: \.needsMethods) {
            await loadMethods()
        }
        if sections.contains(.sessions) {
            await loadSessions()
        }
    }

    func startEmailLink(email: String) async -> Bool {
        let normalized = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !isSaving, Self.isValidEmail(normalized) else { return false }
        return await save {
            self.linkResult = try await self.service.startEmailLink(email: normalized)
        }
    }

    /// Verifies an email link. A failed verification, for example an expired token, sets
    /// `failure` and leaves `signInResult` empty.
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

    /// Verifies the token of an e-mail sign-in link that opened the app (universal link).
    func verifyOpenedLink(token: String, deviceName: String? = nil) async -> Bool {
        isVerifyingLink = true
        defer { isVerifyingLink = false }
        return await verifyEmailLink(token: token, deviceName: deviceName)
    }

    /// Gets a fresh nonce for the next Apple request. Call it before the user taps the
    /// Apple button: the button asks for the hashed nonce synchronously.
    func prepareAppleSignIn() async {
        do {
            appleNonce = try await service.createSignInNonce()
        } catch {
            appleNonce = nil
            failure = AccountAccessFailure(error: error)
        }
    }

    /// The value for `ASAuthorizationAppleIDRequest.nonce`, or `nil` without a nonce.
    var hashedAppleNonce: String? {
        appleNonce.map(AppleSignIn.hashedNonce)
    }

    /// Sends a finished Apple ceremony to the server. The nonce is used once, so the store
    /// gets a new one after each try.
    func signInWithApple(_ credential: AppleSignInCredential, deviceName: String? = nil) async -> Bool {
        guard !isSaving, let nonce = appleNonce else { return false }
        appleNonce = nil
        appleSignInFailed = false
        let ok = await save {
            self.signInResult = try await self.service.signInWithApple(
                credential: credential,
                nonce: nonce,
                deviceName: deviceName
            )
        }
        if !ok {
            appleSignInFailed = true
            let failure = failure
            await prepareAppleSignIn()
            self.failure = failure
        }
        return ok
    }

    /// Records a failed Apple ceremony. A user cancel shows nothing.
    func appleCeremonyFailed(_ error: AppleSignInError) {
        guard error != .canceled else { return }
        appleSignInFailed = true
    }

    func signOut(_ session: AccountSessionSummary) async -> Bool {
        guard let sessionService, !isSaving else { return false }
        return await save {
            try await sessionService.revokeSession(id: session.id)
            self.sessions.removeAll { $0.id == session.id }
            if session.isCurrent {
                self.tokenStore.clear()
                self.isSignedOut = true
            }
        }
    }

    func unlink(_ identity: AccountIdentity) async -> Bool {
        guard !isSaving, identities.count > 1 else { return false }
        return await save {
            try await self.service.unlinkIdentity(id: identity.id)
            self.identities.removeAll { $0.id == identity.id }
        }
    }

    func removePasskey(_ passkey: AccountPasskey) async -> Bool {
        await delete(passkey)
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
