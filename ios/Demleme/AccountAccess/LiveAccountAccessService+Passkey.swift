import Foundation
import OpenAPIRuntime

/// Passkey registration and the passkey second step through the generated client.
///
/// Both finish calls answer with a replacement session and the server closes the old one.
/// The service saves the new token before it returns, so the next request uses it.
extension LiveAccountAccessService {
    func startPasskeyRegistration() async throws -> PasskeyCeremony {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_passkeys_registration_start(.init())
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try PasskeyWire.ceremony(from: capture.data)
    }

    func finishPasskeyRegistration(
        challengeID: String,
        answer: PasskeyRegistrationAnswer,
        name: String?
    ) async throws -> AccountPasskey {
        let credential = try PasskeyWire.credential(answer)
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_passkeys_registration_finish(
                .init(body: .json(.init(challenge_id: challengeID, credential: credential, name: name)))
            )
        }
        guard case .created = output else { throw APIError.unexpected(status: 0) }
        keepReplacement(try PasskeyWire.replacementToken(from: capture.data))
        return try PasskeyWire.registeredPasskey(from: capture.data)
    }

    func startStepUp() async throws -> PasskeyCeremony {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_stepup_start(.init())
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try PasskeyWire.ceremony(from: capture.data)
    }

    func finishStepUp(challengeID: String, answer: PasskeyAssertionAnswer) async throws {
        let credential = try PasskeyWire.credential(answer)
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_stepup_finish(
                .init(body: .json(.init(challenge_id: challengeID, credential: credential)))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        keepReplacement(try PasskeyWire.replacementToken(from: capture.data))
    }
}

/// The parts of the `CeremonyStart` options that the system sheets need.
private struct CeremonyStartWire: Decodable {
    let challengeId: String
    let options: CeremonyOptionsWire
}

private struct CeremonyOptionsWire: Decodable {
    let publicKey: PublicKeyWire
}

private struct PublicKeyWire: Decodable {
    let challenge: String
    /// Registration.
    let rp: EntityWire?
    /// Second step.
    let rpId: String?
    let user: EntityWire?
    let allowCredentials: [EntityWire]?
}

/// The relying party, the user or a credential: each has an `id`.
private struct EntityWire: Decodable {
    let id: String
    let name: String?
}

/// The replacement session of `RegistrationDone` and `StepUpDone`.
private struct ReplacementSessionWire: Decodable {
    struct Session: Decodable {
        let token: String?
    }

    let session: Session
}

private struct RegistrationDoneWire: Decodable {
    let passkey: RegisteredPasskeyWire
}

private struct RegisteredPasskeyWire: Decodable {
    let id: UUID
    let name: String
    let createdAt: Date
    let lastUsedAt: Date?
}

/// The WebAuthn JSON forms of the contract.
private enum PasskeyWire {
    static func ceremony(from data: Data?) throws -> PasskeyCeremony {
        let start = try decode(CeremonyStartWire.self, from: data)
        let key = start.options.publicKey
        guard let relyingParty = key.rp?.id ?? key.rpId,
              let challenge = Base64URL.decode(key.challenge)
        else { throw AccountAccessServiceError.unreadableResponse }
        return PasskeyCeremony(
            challengeID: start.challengeId,
            relyingPartyID: relyingParty,
            challenge: challenge,
            userID: key.user.flatMap { Base64URL.decode($0.id) } ?? Data(),
            userName: key.user?.name ?? "",
            allowedCredentialIDs: (key.allowCredentials ?? []).compactMap { Base64URL.decode($0.id) }
        )
    }

    static func replacementToken(from data: Data?) throws -> String {
        let session = try decode(ReplacementSessionWire.self, from: data).session
        guard let token = session.token, !token.isEmpty else {
            throw AccountAccessServiceError.noIOSSessionToken
        }
        return token
    }

    static func registeredPasskey(from data: Data?) throws -> AccountPasskey {
        let passkey = try decode(RegistrationDoneWire.self, from: data).passkey
        return AccountPasskey(
            id: passkey.id,
            name: passkey.name,
            createdAt: passkey.createdAt,
            lastUsedAt: passkey.lastUsedAt
        )
    }

    static func credential(_ answer: PasskeyRegistrationAnswer) throws -> OpenAPIObjectContainer {
        try credential(id: answer.credentialID, response: [
            "attestationObject": Base64URL.encode(answer.attestationObject),
            "clientDataJSON": Base64URL.encode(answer.clientDataJSON)
        ])
    }

    static func credential(_ answer: PasskeyAssertionAnswer) throws -> OpenAPIObjectContainer {
        try credential(id: answer.credentialID, response: [
            "authenticatorData": Base64URL.encode(answer.authenticatorData),
            "clientDataJSON": Base64URL.encode(answer.clientDataJSON),
            "signature": Base64URL.encode(answer.signature),
            "userHandle": Base64URL.encode(answer.userID)
        ])
    }

    private static func credential(id: Data, response: [String: String]) throws -> OpenAPIObjectContainer {
        let encoded = Base64URL.encode(id)
        let value: [String: (any Sendable)?] = [
            "id": encoded,
            "rawId": encoded,
            "type": "public-key",
            "response": response,
            "extensions": [String: String]()
        ]
        return try OpenAPIObjectContainer(unvalidatedValue: value)
    }

    private static func decode<T: Decodable>(_ type: T.Type, from data: Data?) throws -> T {
        guard let data else { throw AccountAccessServiceError.unreadableResponse }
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
