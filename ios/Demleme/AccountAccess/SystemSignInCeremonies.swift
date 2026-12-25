import AuthenticationServices
import UIKit

/// `SignInCeremonies` with `ASAuthorizationController`. It uses the Apple request and
/// credential rules of `AppleSignIn`, the same as the first sign-in.
@MainActor
final class SystemSignInCeremonies: NSObject, SignInCeremonies {
    private enum Answer: Sendable {
        case apple(AppleSignInCredential)
        case registration(PasskeyRegistrationAnswer)
        case assertion(PasskeyAssertionAnswer)
    }

    private var pending: CheckedContinuation<Answer, any Error>?

    func appleCredential(rawNonce: String) async throws -> AppleSignInCredential {
        let request = ASAuthorizationAppleIDProvider().createRequest()
        AppleSignIn.configure(request, rawNonce: rawNonce)
        guard case let .apple(credential) = try await perform(request) else { throw SignInCeremonyError.failed }
        return credential
    }

    /// The web sheet of the system. Without a client id there is no button and no sheet.
    func googleCredential(rawNonce: String) async throws -> GoogleSignInCredential {
        guard let configuration = GoogleSignInConfiguration.current() else { throw SignInCeremonyError.failed }
        let flow = GoogleSignInFlow(
            configuration: configuration,
            authorize: { page, scheme in
                try await WebAuthorizationSession().callbackURL(for: page, callbackScheme: scheme)
            },
            // An ephemeral session keeps no answer on the disk.
            send: { try await URLSession(configuration: .ephemeral).data(for: $0) }
        )
        return try await flow.credential(rawNonce: rawNonce)
    }

    func createPasskey(_ ceremony: PasskeyCeremony) async throws -> PasskeyRegistrationAnswer {
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(
            relyingPartyIdentifier: ceremony.relyingPartyID
        )
        let request = provider.createCredentialRegistrationRequest(
            challenge: ceremony.challenge,
            name: ceremony.userName,
            userID: ceremony.userID
        )
        guard case let .registration(answer) = try await perform(request) else { throw SignInCeremonyError.failed }
        return answer
    }

    func assertPasskey(_ ceremony: PasskeyCeremony) async throws -> PasskeyAssertionAnswer {
        let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(
            relyingPartyIdentifier: ceremony.relyingPartyID
        )
        let request = provider.createCredentialAssertionRequest(challenge: ceremony.challenge)
        request.allowedCredentials = ceremony.allowedCredentialIDs.map {
            ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0)
        }
        guard case let .assertion(answer) = try await perform(request) else { throw SignInCeremonyError.failed }
        return answer
    }

    private func perform(_ request: ASAuthorizationRequest) async throws -> Answer {
        guard pending == nil else { throw SignInCeremonyError.failed }
        return try await withCheckedThrowingContinuation { continuation in
            pending = continuation
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    private func finish(_ result: Result<Answer, SignInCeremonyError>) {
        let continuation = pending
        pending = nil
        continuation?.resume(with: result.mapError { $0 as any Error })
    }

    private nonisolated static func answer(from credential: any ASAuthorizationCredential) -> Answer? {
        switch credential {
        case let apple as ASAuthorizationAppleIDCredential:
            let value = try? AppleSignIn.credential(
                identityToken: apple.identityToken,
                authorizationCode: apple.authorizationCode,
                fullName: apple.fullName
            )
            return value.map(Answer.apple)
        case let new as ASAuthorizationPlatformPublicKeyCredentialRegistration:
            guard let attestation = new.rawAttestationObject else { return nil }
            return .registration(.init(
                credentialID: new.credentialID,
                attestationObject: attestation,
                clientDataJSON: new.rawClientDataJSON
            ))
        case let used as ASAuthorizationPlatformPublicKeyCredentialAssertion:
            return .assertion(.init(
                credentialID: used.credentialID,
                authenticatorData: used.rawAuthenticatorData,
                clientDataJSON: used.rawClientDataJSON,
                signature: used.signature,
                userID: used.userID
            ))
        default:
            return nil
        }
    }
}

extension SystemSignInCeremonies: ASAuthorizationControllerDelegate {
    nonisolated func authorizationController(
        controller _: ASAuthorizationController,
        didCompleteWithAuthorization authorization: ASAuthorization
    ) {
        let answer = Self.answer(from: authorization.credential)
        // The controller calls its delegate on the main thread.
        MainActor.assumeIsolated {
            if let answer {
                finish(.success(answer))
            } else {
                finish(.failure(.failed))
            }
        }
    }

    nonisolated func authorizationController(
        controller _: ASAuthorizationController,
        didCompleteWithError error: any Error
    ) {
        let canceled = (error as? ASAuthorizationError)?.code == .canceled
        MainActor.assumeIsolated {
            finish(.failure(canceled ? .canceled : .failed))
        }
    }
}

extension SystemSignInCeremonies: ASAuthorizationControllerPresentationContextProviding {
    nonisolated func presentationAnchor(for _: ASAuthorizationController) -> ASPresentationAnchor {
        MainActor.assumeIsolated { Self.keyWindow() }
    }

    /// The window that the system sheets use.
    static func keyWindow() -> ASPresentationAnchor {
        let windows = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows)
        return windows.first(where: \.isKeyWindow) ?? ASPresentationAnchor()
    }
}
