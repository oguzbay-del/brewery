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
    private let onSessionEnded: @MainActor (_ notice: String?) -> Void
    private let linkRequest: any EmailLinkRequestStore
    private let now: @MainActor () -> Date
    private let onIdentityAdded: @MainActor () -> Void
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
    /// True when the Apple or Google ceremony or sign-in call failed (not a user cancel).
    private(set) var providerSignInFailed = false
    /// True while the store sends an e-mail link token from a universal link.
    private(set) var isVerifyingLink = false
    /// True when a system sheet (Apple, Google, passkey) failed. A user cancel does not set it.
    private(set) var ceremonyFailed = false
    /// True when the server wants a new sign-in before it changes the sign-in methods.
    private(set) var needsRecentSignIn = false
    /// An e-mail link that waits for a confirmation, because the app already has a session.
    private(set) var pendingLinkToken: String?
    /// The sign-in methods of another account with the same address (`account_hint`), after a
    /// sign-in. The server does not merge the accounts; the app tells the user.
    private(set) var accountHint: [String]?
    /// The result of "add to this account" for an e-mail link.
    private(set) var emailLinkOutcome: EmailLinkOutcome?

    init(
        service: AccountAccessService,
        sessionService: (any AccountSessionService)? = nil,
        tokenStore: any SessionTokenStore = KeychainSessionTokenStore.shared,
        onSessionEnded: @escaping @MainActor (_ notice: String?) -> Void = {
            SessionMonitor.shared.sessionEnded(notice: $0)
        },
        linkRequest: (any EmailLinkRequestStore)? = nil,
        now: @escaping @MainActor () -> Date = { Date() },
        onIdentityAdded: @escaping @MainActor () -> Void = { SessionMonitor.shared.identityAdded() }
    ) {
        self.service = service
        self.sessionService = sessionService
        self.tokenStore = tokenStore
        self.onSessionEnded = onSessionEnded
        self.linkRequest = linkRequest ?? KeychainEmailLinkRequestStore.shared
        self.now = now
        self.onIdentityAdded = onIdentityAdded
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
            let result = try await self.service.startEmailLink(email: normalized)
            self.linkResult = result
            // A signed-in user asked for this link: it can add the address to the account.
            if self.tokenStore.token() != nil {
                let until = self.now().addingTimeInterval(TimeInterval(result.expiresIn))
                self.linkRequest.save(EmailLinkRequest(email: normalized, until: until))
            }
        }
    }

    /// Verifies an email link. A failed verification, for example an expired token, sets
    /// `failure` and leaves `signInResult` empty.
    func verifyEmailLink(token: String, deviceName: String? = nil) async -> Bool {
        guard !isSaving, !token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return false
        }
        return await save {
            let result = try await self.service.verifyEmailLink(
                token: token,
                deviceName: deviceName
            )
            self.signInResult = result
            self.finishSignIn(result)
        }
    }

    /// Verifies the token of an e-mail sign-in link that opened the app (universal link).
    func verifyOpenedLink(token: String, deviceName: String? = nil) async -> Bool {
        isVerifyingLink = true
        defer { isVerifyingLink = false }
        return await verifyEmailLink(token: token, deviceName: deviceName)
    }

    /// An e-mail sign-in link opened the app. Without a session the store sends the token at
    /// once. With a session it only keeps the token: a link from another person must not
    /// change the account without a question. Returns `true` after a sign-in.
    func receiveLink(token: String, deviceName: String? = nil) async -> Bool {
        guard !isVerifyingLink else { return false }
        guard tokenStore.token() == nil else {
            pendingLinkToken = token
            return false
        }
        return await verifyOpenedLink(token: token, deviceName: deviceName)
    }

    /// The user confirmed the waiting link.
    func confirmLink(token: String, deviceName: String? = nil) async -> Bool {
        pendingLinkToken = nil
        guard !isVerifyingLink else { return false }
        return await verifyOpenedLink(token: token, deviceName: deviceName)
    }

    func discardPendingLink() {
        pendingLinkToken = nil
    }

    /// The address that the waiting link can add to the signed-in account. Only a link that the
    /// user asked for on this device has one, while it is valid; the server refuses a link for
    /// another address.
    var pendingAddEmail: String? {
        guard pendingLinkToken != nil, let request = linkRequest.request(), request.until > now() else {
            return nil
        }
        return request.email
    }

    /// Adds the address of the link to the signed-in account (`me_identities_link`, `email`).
    /// The token works once; a refusal for the second step does not use it.
    func addPendingEmail(token: String, ceremonies: any SignInCeremonies) async -> Bool {
        pendingLinkToken = nil
        emailLinkOutcome = nil
        guard let expected = linkRequest.request()?.email else {
            emailLinkOutcome = .failed
            return false
        }
        // The second step needs to know if the account has a passkey.
        passkeys = (try? await service.listPasskeys()) ?? passkeys
        var added: AccountIdentity?
        var refusal: EmailLinkOutcome?
        let ok = await protected(ceremonies) {
            do {
                added = try await self.service.linkIdentity(
                    provider: SignInProvider.email.rawValue,
                    idToken: nil,
                    nonce: nil,
                    emailToken: token,
                    expectedEmail: expected
                )
            } catch {
                refusal = EmailLinkOutcome.refused(error)
                throw error
            }
        }
        if ok, let added {
            identities.removeAll { $0.id == added.id }
            identities.append(added)
            linkRequest.clear()
            emailLinkOutcome = .added(email: added.label ?? expected)
            onIdentityAdded()
        } else {
            emailLinkOutcome = needsRecentSignIn ? .signInAgain : refusal ?? .failed
        }
        return ok
    }

    func dismissEmailLinkOutcome() {
        emailLinkOutcome = nil
    }

    func dismissAccountHint() {
        accountHint = nil
    }

    private func finishSignIn(_ result: EmailSignInResult) {
        // The request belongs to the session before this sign-in.
        linkRequest.clear()
        accountHint = result.conflictingProviders.isEmpty ? nil : result.conflictingProviders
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
        providerSignInFailed = false
        let ok = await save {
            let result = try await self.service.signInWithApple(
                credential: credential,
                nonce: nonce,
                deviceName: deviceName
            )
            self.signInResult = result
            self.finishSignIn(result)
        }
        if !ok {
            providerSignInFailed = true
            let failure = failure
            await prepareAppleSignIn()
            self.failure = failure
        }
        return ok
    }

    /// Records a failed Apple ceremony. A user cancel shows nothing.
    func appleCeremonyFailed(_ error: AppleSignInError) {
        guard error != .canceled else { return }
        providerSignInFailed = true
    }

    func signOut(_ session: AccountSessionSummary) async -> Bool {
        guard let sessionService, !isSaving else { return false }
        return await save {
            try await sessionService.revokeSession(id: session.id)
            self.sessions.removeAll { $0.id == session.id }
            if session.isCurrent {
                self.endLocalSession()
            }
        }
    }

    /// Forgets the session that the server has closed and opens the sign-in screen.
    func endLocalSession(notice: String? = nil) {
        tokenStore.clear()
        linkRequest.clear()
        isSignedOut = true
        onSessionEnded(notice)
    }

    func unlink(_ identity: AccountIdentity) async -> Bool {
        guard !isSaving, identities.count > 1 else { return false }
        return await save {
            try await self.service.unlinkIdentity(id: identity.id)
            self.identities.removeAll { $0.id == identity.id }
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
        ceremonyFailed = false
        needsRecentSignIn = false
        do {
            try await operation()
            isSaving = false
            return true
        } catch {
            // `step_up_required` (for example unlink) asks for a new sign-in, not for a permission.
            record(error)
            isSaving = false
            return false
        }
    }
}

/// Google sign-in, linking a sign-in method, and adding and removing a passkey. The server asks for a second step here
/// (`403 step_up_required`): with a passkey the store does it and tries again once.
extension AccountAccessStore {
    /// Apple and Google have a sheet. An e-mail address comes with its link (`addPendingEmail`).
    func linkProvider(_ provider: SignInProvider, ceremonies: any SignInCeremonies) async -> Bool {
        guard provider != .email else { return false }
        var proof: (nonce: String, identityToken: String)?
        return await protected(ceremonies) {
            if proof == nil {
                let nonce = try await self.service.createSignInNonce()
                let token: String
                if provider == .google {
                    token = try await ceremonies.googleCredential(rawNonce: nonce).identityToken
                } else {
                    token = try await ceremonies.appleCredential(rawNonce: nonce).identityToken
                }
                proof = (nonce, token)
            }
            guard let proof else { return }
            let identity = try await self.service.linkIdentity(
                provider: provider.rawValue,
                idToken: proof.identityToken,
                nonce: proof.nonce,
                emailToken: nil,
                expectedEmail: nil
            )
            self.identities.removeAll { $0.id == identity.id }
            self.identities.append(identity)
        }
    }

    /// Runs the Google sheet and sends its identity token to the server. The sheet starts after
    /// the tap, so the store gets the nonce here and not before.
    func signInWithGoogle(ceremonies: any SignInCeremonies, deviceName: String? = nil) async -> Bool {
        guard !isSaving else { return false }
        providerSignInFailed = false
        var isCanceled = false
        let ok = await save {
            do {
                let nonce = try await self.service.createSignInNonce()
                let credential = try await ceremonies.googleCredential(rawNonce: nonce)
                let result = try await self.service.signInWithGoogle(
                    credential: credential,
                    nonce: nonce,
                    deviceName: deviceName
                )
                self.signInResult = result
                self.finishSignIn(result)
            } catch SignInCeremonyError.canceled {
                isCanceled = true
                throw SignInCeremonyError.canceled
            }
        }
        providerSignInFailed = !ok && !isCanceled
        return ok
    }

    func addPasskey(ceremonies: any SignInCeremonies, name: String?) async -> Bool {
        await protected(ceremonies) {
            let ceremony = try await self.service.startPasskeyRegistration()
            let answer = try await ceremonies.createPasskey(ceremony)
            let passkey = try await self.service.finishPasskeyRegistration(
                challengeID: ceremony.challengeID,
                answer: answer,
                name: name.map { String($0.prefix(100)) }
            )
            self.passkeys.append(passkey)
        }
    }

    func removePasskey(_ passkey: AccountPasskey, ceremonies: any SignInCeremonies) async -> Bool {
        await protected(ceremonies) {
            try await self.service.deletePasskey(id: passkey.id)
            self.passkeys.removeAll { $0.id == passkey.id }
        }
    }

    /// Runs an operation that can need the second step. The operation can run two times.
    func protected(
        _ ceremonies: any SignInCeremonies,
        _ operation: () async throws -> Void
    ) async -> Bool {
        guard !isSaving else { return false }
        isSaving = true
        defer { isSaving = false }
        failure = nil
        ceremonyFailed = false
        needsRecentSignIn = false
        do {
            do {
                try await operation()
            } catch where Self.isStepUp(error) && !passkeys.isEmpty {
                let ceremony = try await service.startStepUp()
                let answer = try await ceremonies.assertPasskey(ceremony)
                try await service.finishStepUp(challengeID: ceremony.challengeID, answer: answer)
                try await operation()
            }
            return true
        } catch {
            record(error)
            return false
        }
    }

    private func record(_ error: any Error) {
        if let ceremony = error as? SignInCeremonyError {
            ceremonyFailed = ceremony != .canceled
        } else if Self.isStepUp(error) {
            needsRecentSignIn = true
        } else {
            failure = AccountAccessFailure(error: error)
        }
    }

    private static func isStepUp(_ error: any Error) -> Bool {
        APIError.unwrap(error)?.code == "step_up_required"
    }
}
