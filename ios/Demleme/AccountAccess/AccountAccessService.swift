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
    func verifyEmailLink(token: String, deviceName: String?) async throws -> EmailSignInResult
    func listIdentities() async throws -> [AccountIdentity]
    func linkIdentity(
        provider: String,
        idToken: String?,
        nonce: String?,
        emailToken: String?
    ) async throws -> AccountIdentity
    func unlinkIdentity(id: UUID) async throws
    func listPasskeys() async throws -> [AccountPasskey]
    func deletePasskey(id: UUID) async throws
}

enum AccountAccessServiceError: Error, Equatable, Sendable {
    case noIOSSessionToken
    case unreadableResponse
}

struct UnavailableAccountAccessService: AccountAccessService {
    let error: any Error

    func startEmailLink(email _: String) async throws -> EmailLinkResult { throw error }
    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult { throw error }
    func listIdentities() async throws -> [AccountIdentity] { throw error }
    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?
    ) async throws -> AccountIdentity { throw error }
    func unlinkIdentity(id _: UUID) async throws { throw error }
    func listPasskeys() async throws -> [AccountPasskey] { throw error }
    func deletePasskey(id _: UUID) async throws { throw error }
}
