import Foundation

/// Uses only account and authentication operations from the generated OpenAPI client.
/// Session persistence remains with the app integration owner (issue #1799 keeps the token
/// of `verifyEmailLink`, `signInWithApple` and `signInWithGoogle` in the Keychain).
struct LiveAccountAccessService: AccountAccessService {
    let api: APIClient
    let tokenStore: any SessionTokenStore
    /// Keeps the id of the signed-in user for the brew-day files.
    var users: any SignedInUserStore = DeviceSignedInUser()
    /// Runs after a replacement token is saved.
    var onSessionReplaced: @Sendable () -> Void = { SessionMonitor.tokenReplaced() }

    init(api: APIClient, tokenStore: any SessionTokenStore = KeychainSessionTokenStore.shared) {
        self.api = api
        self.tokenStore = tokenStore
    }

    func startEmailLink(email: String) async throws -> EmailLinkResult {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.auth_email_start(
                .init(body: .json(.init(client: .ios, email: email)))
            )
        }
        guard case .accepted = output else { throw APIError.unexpected(status: 0) }
        return try decode(EmailStartDTO.self, from: capture).value
    }

    func verifyEmailLink(token: String, deviceName: String?) async throws -> EmailSignInResult {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.auth_email_verify(
                .init(body: .json(.init(
                    client: .ios,
                    device_name: deviceName,
                    remember: false,
                    token: token
                )))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let result = try decode(LoginResponseDTO.self, from: capture).value
        keepSignIn(result)
        return result
    }

    func createSignInNonce() async throws -> String {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.auth_nonce_create(.init())
        }
        guard case .created = output else { throw APIError.unexpected(status: 0) }
        return try decode(NonceDTO.self, from: capture).nonce
    }

    func signInWithApple(
        credential: AppleSignInCredential,
        nonce: String,
        deviceName: String?
    ) async throws -> EmailSignInResult {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.auth_apple_login(
                .init(body: .json(.init(
                    authorization_code: credential.authorizationCode,
                    client: .ios,
                    device_name: deviceName,
                    display_name: credential.displayName,
                    id_token: credential.identityToken,
                    nonce: nonce,
                    remember: false
                )))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let result = try decode(LoginResponseDTO.self, from: capture).value
        keepSignIn(result)
        return result
    }

    func signInWithGoogle(
        credential: GoogleSignInCredential,
        nonce: String,
        deviceName: String?
    ) async throws -> EmailSignInResult {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.auth_google_login(
                .init(body: .json(.init(
                    client: .ios,
                    device_name: deviceName,
                    id_token: credential.identityToken,
                    nonce: nonce,
                    remember: false
                )))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        let result = try decode(LoginResponseDTO.self, from: capture).value
        keepSignIn(result)
        return result
    }

    func listIdentities() async throws -> [AccountIdentity] {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_identities_list(.init())
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode(IdentityPageDTO.self, from: capture).items.map(\.value)
    }

    func linkIdentity(
        provider: String,
        idToken: String?,
        nonce: String?,
        emailToken: String?,
        expectedEmail: String?
    ) async throws -> AccountIdentity {
        let capture = APIResponseCapture()
        let body = Components.Schemas.LinkIdentityRequest(
            expected_email: expectedEmail,
            id_token: idToken,
            nonce: nonce,
            provider: provider,
            token: emailToken
        )
        do {
            return try await link(body, capture: capture)
        } catch {
            if let refusal = EmailLinkRefusal(errorBody: capture.errorBody) { throw refusal }
            throw error
        }
    }

    private func link(
        _ body: Components.Schemas.LinkIdentityRequest,
        capture: APIResponseCapture
    ) async throws -> AccountIdentity {
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_identities_link(.init(body: .json(body)))
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        // The answer has a replacement session and the server closes the old one.
        let link = try decode(IdentityLinkDTO.self, from: capture)
        guard let token = link.session.token, !token.isEmpty else {
            throw AccountAccessServiceError.noIOSSessionToken
        }
        keepReplacement(token)
        return link.identity.value
    }

    /// Saves the token of a replacement session: the next request must use it.
    func keepReplacement(_ token: String) {
        tokenStore.save(token)
        onSessionReplaced()
    }

    private func keepSignIn(_ result: EmailSignInResult) {
        users.save(result.userID.uuidString)
        tokenStore.save(result.session.token)
    }

    func unlinkIdentity(id: UUID) async throws {
        let output = try await api.client.me_identities_unlink(
            .init(path: .init(id: id.uuidString))
        )
        guard case .noContent = output else { throw APIError.unexpected(status: 0) }
    }

    func listPasskeys() async throws -> [AccountPasskey] {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_passkeys_list(.init())
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode([PasskeyDTO].self, from: capture).map(\.value)
    }

    func deletePasskey(id: UUID) async throws {
        let output = try await api.client.me_passkeys_delete(
            .init(path: .init(id: id.uuidString))
        )
        guard case .noContent = output else { throw APIError.unexpected(status: 0) }
    }

    private func decode<T: Decodable>(_ type: T.Type, from capture: APIResponseCapture) throws -> T {
        guard let data = capture.data else { throw AccountAccessServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .rfc3339
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw AccountAccessServiceError.unreadableResponse
        }
    }
}

private struct EmailStartDTO: Decodable {
    let expiresIn: Int

    var value: EmailLinkResult { .init(expiresIn: expiresIn) }
}

private struct NonceDTO: Decodable {
    let nonce: String
}

private struct LoginResponseDTO: Decodable {
    struct AccountHint: Decodable {
        let providers: [String]
    }

    struct Session: Decodable {
        let id: UUID
        let token: String?
        let expiresAt: Date
    }

    struct User: Decodable {
        let id: UUID
    }

    let accountHint: AccountHint?
    let isNewUser: Bool
    let session: Session
    let user: User

    var value: EmailSignInResult {
        get throws {
            guard let token = session.token, !token.isEmpty else {
                throw AccountAccessServiceError.noIOSSessionToken
            }
            return .init(
                session: .init(id: session.id, token: token, expiresAt: session.expiresAt),
                userID: user.id,
                isNewUser: isNewUser,
                conflictingProviders: accountHint?.providers ?? []
            )
        }
    }
}

private struct IdentityPageDTO: Decodable {
    let items: [IdentityDTO]
}

private struct IdentityLinkDTO: Decodable {
    struct Session: Decodable {
        let token: String?
    }

    let identity: IdentityDTO
    let session: Session
}

private struct IdentityDTO: Decodable {
    let id: UUID
    let provider: String
    let label: String?
    let linkedAt: Date

    var value: AccountIdentity {
        .init(id: id, provider: provider, label: label, linkedAt: linkedAt)
    }
}

private struct PasskeyDTO: Decodable {
    let id: UUID
    let name: String
    let createdAt: Date
    let lastUsedAt: Date?

    var value: AccountPasskey {
        .init(id: id, name: name, createdAt: createdAt, lastUsedAt: lastUsedAt)
    }
}
