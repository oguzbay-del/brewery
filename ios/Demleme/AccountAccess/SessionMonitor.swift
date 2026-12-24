import Foundation
import Observation

/// The one signal for "the session of this user has ended". The app shell reads it to open
/// the sign-in gate and to rebuild the screens for the next user.
///
/// Two places end a session: a sign-out (`AccountAccessStore`) and a 401 answer that closes
/// the session (`APIHeadersMiddleware`). A replacement token (second step, new passkey) keeps
/// the same user, so it does not use this type.
@MainActor
@Observable
final class SessionMonitor {
    static let shared = SessionMonitor()

    /// Changes for each new sign-in. The screens use it as their identity.
    private(set) var generation = 0
    private(set) var isSignedOut = false
    /// A text for the sign-in screen, for example after an account deletion request.
    private(set) var notice: String?
    /// Counts the sessions that came back after `sessionEnded`: a replacement token arrived
    /// after a 401 of the old token. The app shell then reads the state again.
    private(set) var restored = 0
    /// Counts the sign-in methods that the e-mail link added. An open account screen reads the
    /// methods again.
    private(set) var identityChanges = 0

    func identityAdded() {
        identityChanges += 1
    }

    /// The session has ended. A second call keeps the state and can add the notice.
    func sessionEnded(notice: String? = nil) {
        isSignedOut = true
        if let notice { self.notice = notice }
    }

    /// The server gave a new session. Reset the data of the previous user before this call.
    func sessionStarted() {
        isSignedOut = false
        notice = nil
        generation += 1
    }

    /// A replacement token was saved. When the sign-in screen is open (a 401 of the old token
    /// came first), the session is valid again.
    @discardableResult
    nonisolated static func tokenReplaced(
        monitor: SessionMonitor? = nil,
        store: any SessionTokenStore = KeychainSessionTokenStore.shared
    ) -> Task<Void, Never> {
        Task { @MainActor in
            let target = monitor ?? .shared
            guard target.isSignedOut, store.token() != nil else { return }
            target.sessionStarted()
            target.restored += 1
        }
    }

    /// The API client removed the saved token. The signal arrives later on the main actor, so
    /// a token that a sign-in or a second step saved in the meantime wins.
    @discardableResult
    nonisolated static func tokenCleared(
        monitor: SessionMonitor? = nil,
        store: any SessionTokenStore = KeychainSessionTokenStore.shared
    ) -> Task<Void, Never> {
        Task { @MainActor in
            guard store.token() == nil else { return }
            (monitor ?? .shared).sessionEnded()
        }
    }
}
