import AuthenticationServices
import CryptoKit
import Foundation

/// The values that a finished Sign in with Apple ceremony gives the app.
/// The server checks the identity token (signature, issuer, audience and nonce).
struct AppleSignInCredential: Sendable, Equatable {
    let identityToken: String
    let authorizationCode: String?
    /// Apple sends the name only on the first authorization, and only to the app.
    let displayName: String?
}

enum AppleSignInError: Error, Equatable, Sendable {
    /// The user closed the Apple sheet. The app shows no error for this.
    case canceled
    /// Apple gave no identity token or another credential type.
    case missingIdentityToken
    /// Any other ceremony failure.
    case failed
}

/// Helpers for the Sign in with Apple request. The nonce rule is in the server
/// (`POST /v1/auth/nonce`): the app gives Apple the SHA-256 (hex) of the raw nonce and
/// sends the raw nonce to `POST /v1/auth/apple`.
enum AppleSignIn {
    /// Lower-case hex SHA-256 of `nonce`, the value for `ASAuthorizationAppleIDRequest.nonce`.
    static func hashedNonce(_ nonce: String) -> String {
        SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    /// Sets the scopes and the hashed nonce on the Apple request.
    @MainActor
    static func configure(_ request: ASAuthorizationAppleIDRequest, rawNonce: String) {
        request.requestedScopes = [.fullName, .email]
        request.nonce = hashedNonce(rawNonce)
    }

    /// Reads the credential from a finished authorization.
    @MainActor
    static func credential(from authorization: ASAuthorization) throws -> AppleSignInCredential {
        guard let apple = authorization.credential as? ASAuthorizationAppleIDCredential else {
            throw AppleSignInError.missingIdentityToken
        }
        return try credential(
            identityToken: apple.identityToken,
            authorizationCode: apple.authorizationCode,
            fullName: apple.fullName
        )
    }

    /// Testable part of `credential(from:)`.
    static func credential(
        identityToken: Data?,
        authorizationCode: Data?,
        fullName: PersonNameComponents?
    ) throws -> AppleSignInCredential {
        guard let identityToken,
              let token = String(data: identityToken, encoding: .utf8),
              !token.isEmpty
        else {
            throw AppleSignInError.missingIdentityToken
        }
        let code = authorizationCode.flatMap { String(data: $0, encoding: .utf8) }
        return AppleSignInCredential(
            identityToken: token,
            authorizationCode: code?.isEmpty == false ? code : nil,
            displayName: displayName(fullName)
        )
    }

    /// The formatted name, or `nil` when Apple sent no name.
    static func displayName(_ components: PersonNameComponents?) -> String? {
        guard let components else { return nil }
        let name = PersonNameComponentsFormatter.localizedString(from: components, style: .default)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? nil : String(name.prefix(100))
    }

    /// Maps a ceremony error. A user cancel is not a failure.
    static func error(from error: any Error) -> AppleSignInError {
        if let error = error as? ASAuthorizationError, error.code == .canceled {
            return .canceled
        }
        if let error = error as? AppleSignInError {
            return error
        }
        return .failed
    }
}
