import Foundation

/// What the server did with "add to this account" for an e-mail link.
enum EmailLinkOutcome: Equatable, Sendable {
    case added(email: String)
    /// The address is a sign-in method of another account.
    case inUse
    /// The link is expired or was used.
    case expired
    /// The server wants a new sign-in before it changes the sign-in methods.
    case signInAgain
    case failed

    static func refused(failure: AccountAccessFailure?, needsRecentSignIn: Bool) -> EmailLinkOutcome {
        if needsRecentSignIn { return .signInAgain }
        switch failure {
        case .conflict: return .inUse
        case .unauthenticated: return .expired
        default: return .failed
        }
    }
}

/// The end time of the last e-mail link that a signed-in user asked for on this device.
/// It keeps no address and no token.
@MainActor
protocol EmailLinkRequestStore: AnyObject {
    var requestedUntil: Date? { get set }
}

/// Kept in the user defaults: the user leaves the app to read the mail.
@MainActor
final class DefaultsEmailLinkRequestStore: EmailLinkRequestStore {
    static let shared = DefaultsEmailLinkRequestStore()
    static let key = "account.email_link_requested_until"

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    var requestedUntil: Date? {
        get { defaults.object(forKey: Self.key) as? Date }
        set { defaults.set(newValue, forKey: Self.key) }
    }
}
