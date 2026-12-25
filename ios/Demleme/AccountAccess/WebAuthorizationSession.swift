import AuthenticationServices

/// One `ASWebAuthenticationSession` as an async call. Make a new value for each attempt.
@MainActor
final class WebAuthorizationSession: NSObject {
    private var session: ASWebAuthenticationSession?
    private var continuation: CheckedContinuation<URL, any Error>?

    /// Opens `page` in the system sheet and returns the address with `callbackScheme`.
    func callbackURL(for page: URL, callbackScheme: String) async throws -> URL {
        guard session == nil else { throw SignInCeremonyError.failed }
        return try await withCheckedThrowingContinuation { continuation in
            self.continuation = continuation
            // The system can call the handler on another thread, so the handler has no actor.
            let session = ASWebAuthenticationSession(
                url: page,
                callbackURLScheme: callbackScheme
            ) { @Sendable url, error in
                let result = Self.result(url: url, error: error)
                Task { @MainActor in self.finish(result) }
            }
            session.presentationContextProvider = self
            self.session = session
            if !session.start() {
                finish(.failure(.failed))
            }
        }
    }

    /// The first result counts. A failed start can also call the handler.
    private func finish(_ result: Result<URL, SignInCeremonyError>) {
        let waiting = continuation
        continuation = nil
        session = nil
        waiting?.resume(with: result.mapError { $0 as any Error })
    }

    /// Internal so tests can check it.
    nonisolated static func result(url: URL?, error: (any Error)?) -> Result<URL, SignInCeremonyError> {
        if let url, error == nil { return .success(url) }
        let isCancel = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
        return .failure(isCancel ? .canceled : .failed)
    }
}

extension WebAuthorizationSession: ASWebAuthenticationPresentationContextProviding {
    nonisolated func presentationAnchor(for _: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated { SystemSignInCeremonies.keyWindow() }
    }
}
