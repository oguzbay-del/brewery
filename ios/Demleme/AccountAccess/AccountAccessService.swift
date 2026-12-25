import Foundation

enum SignInProvider: String, CaseIterable, Sendable, Equatable {
    case apple
    case google
    case email
}

struct AccountIdentity: Sendable, Equatable, Identifiable {
    let id: UUID
    let provider: String
    let label: String?
    let linkedAt: Date
}

struct AccountPasskey: Sendable, Equatable, Identifiable {
    let id: UUID
    let name: String
    let createdAt: Date
    let lastUsedAt: Date?
}

struct EmailLinkResult: Sendable, Equatable {
    let expiresIn: Int
}

struct AccountSession: Sendable, Equatable {
    let id: UUID
    let token: String
    let expiresAt: Date
}

struct EmailSignInResult: Sendable, Equatable {
    let session: AccountSession
    let userID: UUID
    let isNewUser: Bool
    let conflictingProviders: [String]
}

protocol AccountAccessService: Sendable {
    func startEmailLink(email: String) async throws -> EmailLinkResult
    func createSignInNonce() async throws -> String
    func signInWithApple(
        credential: AppleSignInCredential,
        nonce: String,
        deviceName: String?
    ) async throws -> EmailSignInResult
    func signInWithGoogle(
        credential: GoogleSignInCredential,
        nonce: String,
        deviceName: String?
    ) async throws -> EmailSignInResult
    func verifyEmailLink(token: String, deviceName: String?) async throws -> EmailSignInResult
    func listIdentities() async throws -> [AccountIdentity]
    func linkIdentity(
        provider: String,
        idToken: String?,
        nonce: String?,
        emailToken: String?,
        expectedEmail: String?
    ) async throws -> AccountIdentity
    func unlinkIdentity(id: UUID) async throws
    func listPasskeys() async throws -> [AccountPasskey]
    func deletePasskey(id: UUID) async throws
    func startPasskeyRegistration() async throws -> PasskeyCeremony
    func finishPasskeyRegistration(
        challengeID: String,
        answer: PasskeyRegistrationAnswer,
        name: String?
    ) async throws -> AccountPasskey
    func startStepUp() async throws -> PasskeyCeremony
    func finishStepUp(challengeID: String, answer: PasskeyAssertionAnswer) async throws
}

enum AccountAccessServiceError: Error, Equatable, Sendable {
    case noIOSSessionToken
    case unreadableResponse
    case unsupported
}

/// Sign in with Apple and Google (E62). The default implementations keep older fakes compiling.
/// `LiveAccountAccessService` implements the operations.
extension AccountAccessService {
    /// `POST /v1/auth/nonce`: a single-use raw nonce for one Apple or Google sign-in.
    func createSignInNonce() async throws -> String {
        throw AccountAccessServiceError.unsupported
    }

    /// `POST /v1/auth/apple` with `client: ios`. The result has the same shape as the
    /// e-mail sign-in result.
    func signInWithApple(
        credential _: AppleSignInCredential,
        nonce _: String,
        deviceName _: String?
    ) async throws -> EmailSignInResult {
        throw AccountAccessServiceError.unsupported
    }

    /// `POST /v1/auth/google` with `client: ios`. The server accepts the client id of the app
    /// only when `GOOGLE_CLIENT_IDS` has it.
    func signInWithGoogle(
        credential _: GoogleSignInCredential,
        nonce _: String,
        deviceName _: String?
    ) async throws -> EmailSignInResult {
        throw AccountAccessServiceError.unsupported
    }
}

/// Passkeys (E62). `LiveAccountAccessService` implements these operations.
extension AccountAccessService {
    func startPasskeyRegistration() async throws -> PasskeyCeremony {
        throw AccountAccessServiceError.unsupported
    }

    func finishPasskeyRegistration(
        challengeID _: String,
        answer _: PasskeyRegistrationAnswer,
        name _: String?
    ) async throws -> AccountPasskey {
        throw AccountAccessServiceError.unsupported
    }

    func startStepUp() async throws -> PasskeyCeremony {
        throw AccountAccessServiceError.unsupported
    }

    func finishStepUp(challengeID _: String, answer _: PasskeyAssertionAnswer) async throws {
        throw AccountAccessServiceError.unsupported
    }
}

struct UnavailableAccountAccessService: AccountAccessService {
    let error: any Error

    func startEmailLink(email _: String) async throws -> EmailLinkResult { throw error }
    func createSignInNonce() async throws -> String { throw error }
    func signInWithApple(
        credential _: AppleSignInCredential,
        nonce _: String,
        deviceName _: String?
    ) async throws -> EmailSignInResult { throw error }
    func signInWithGoogle(
        credential _: GoogleSignInCredential,
        nonce _: String,
        deviceName _: String?
    ) async throws -> EmailSignInResult { throw error }
    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult { throw error }
    func listIdentities() async throws -> [AccountIdentity] { throw error }
    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?,
        expectedEmail _: String?
    ) async throws -> AccountIdentity { throw error }
    func unlinkIdentity(id _: UUID) async throws { throw error }
    func listPasskeys() async throws -> [AccountPasskey] { throw error }
    func deletePasskey(id _: UUID) async throws { throw error }
}
