import Foundation

/// The invitation that a `/invite` universal link names. The token is the credential:
/// it is never logged, and the descriptions do not show it.
struct InvitationLink: Identifiable, Equatable, Sendable, CustomStringConvertible, CustomDebugStringConvertible {
    let id = UUID()
    let token: String

    var description: String { "InvitationLink" }
    var debugDescription: String { description }

    static func == (lhs: InvitationLink, rhs: InvitationLink) -> Bool { lhs.token == rhs.token }

    /// The invitation of a universal link on `domain`, or `nil` for any other URL.
    init?(url: URL, domain: String?) {
        guard let token = SignInLink.inviteToken(from: url, domain: domain) else { return nil }
        self.token = token
    }
}
