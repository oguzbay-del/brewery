import Foundation

/// The options of a WebAuthn ceremony (`CeremonyStart`). The server sends the binary
/// values as base64url text.
struct PasskeyCeremony: Sendable, Equatable {
    let challengeID: String
    let relyingPartyID: String
    let challenge: Data
    /// Registration only.
    let userID: Data
    let userName: String
    /// Second step only: the passkeys that can answer.
    let allowedCredentialIDs: [Data]
}

/// What the authenticator gives for a new passkey.
struct PasskeyRegistrationAnswer: Sendable, Equatable {
    let credentialID: Data
    let attestationObject: Data
    let clientDataJSON: Data
}

/// What the authenticator gives for the second step.
struct PasskeyAssertionAnswer: Sendable, Equatable {
    let credentialID: Data
    let authenticatorData: Data
    let clientDataJSON: Data
    let signature: Data
    let userID: Data
}

enum SignInCeremonyError: Error, Equatable, Sendable {
    /// The user closed the system sheet. The app shows no error for this.
    case canceled
    case failed
}

/// The system sheets of the sign-in methods: Apple, Google and passkeys.
@MainActor
protocol SignInCeremonies: AnyObject {
    func appleCredential(rawNonce: String) async throws -> AppleSignInCredential
    func googleCredential(rawNonce: String) async throws -> GoogleSignInCredential
    func createPasskey(_ ceremony: PasskeyCeremony) async throws -> PasskeyRegistrationAnswer
    func assertPasskey(_ ceremony: PasskeyCeremony) async throws -> PasskeyAssertionAnswer
}

extension SignInCeremonies {
    /// Fakes without a Google sheet use this.
    func googleCredential(rawNonce _: String) async throws -> GoogleSignInCredential {
        throw SignInCeremonyError.failed
    }
}

/// Base64url without padding (RFC 4648 section 5), the WebAuthn JSON form of binary values.
enum Base64URL {
    static func encode(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static func decode(_ text: String) -> Data? {
        var base64 = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
        return Data(base64Encoded: base64)
    }
}
