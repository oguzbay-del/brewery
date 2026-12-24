import Foundation

/// What the server did with "add to this account" for an e-mail link.
enum EmailLinkOutcome: Equatable, Sendable {
    case added(email: String)
    /// The address is a sign-in method of another account.
    case inUse
    /// The link is expired or was used.
    case expired
    /// The link is for another address than the one that the user asked for.
    case mismatch
    /// The server wants a new sign-in before it changes the sign-in methods.
    case signInAgain
    case sessionEnded
    /// No clear answer arrived: the server can have added the address.
    case unknown
    case failed

    /// The outcome of a failed `me_identities_link`. `nil` for the second step, which the store
    /// handles.
    static func refused(_ error: any Error) -> EmailLinkOutcome? {
        if let refusal = error as? EmailLinkRefusal {
            return refusal == .mismatch ? .mismatch : .expired
        }
        if error is SignInCeremonyError { return .failed }
        // A transport failure, or a success answer that the app cannot read.
        guard let api = APIError.unwrap(error), api.status < 500 else { return .unknown }
        switch api.code {
        case "step_up_required": return nil
        case "conflict": return .inUse
        default: return api.status == 401 ? .sessionEnded : .failed
        }
    }
}

/// The field issues of a refused e-mail link that have their own text.
enum EmailLinkRefusal: Error, Equatable, Sendable {
    case mismatch
    case expiredLink

    init?(errorBody: Data?) {
        guard let errorBody, let body = try? JSONDecoder().decode(EmailLinkProblem.self, from: errorBody) else {
            return nil
        }
        let codes = body.errors?.compactMap(\.code) ?? []
        if codes.contains("email_mismatch") {
            self = .mismatch
        } else if codes.contains("invalid_or_expired") {
            self = .expiredLink
        } else {
            return nil
        }
    }
}

/// The field issues of a problem body.
private struct EmailLinkProblem: Decodable {
    struct Issue: Decodable {
        let code: String?
    }

    let errors: [Issue]?
}

/// The last e-mail link that a signed-in user asked for on this device. It keeps no token.
struct EmailLinkRequest: Codable, Equatable, Sendable {
    /// The address as the user typed it, without outer spaces. The server compares it.
    let email: String
    /// The end of the validity of the link.
    let until: Date
}

protocol EmailLinkRequestStore: Sendable {
    func request() -> EmailLinkRequest?
    func save(_ request: EmailLinkRequest)
    func clear()
}

/// Kept in the Keychain (this device only): the user leaves the app to read the mail.
struct KeychainEmailLinkRequestStore: EmailLinkRequestStore {
    static let shared = KeychainEmailLinkRequestStore()

    /// One Keychain item with the request as JSON.
    var item: any SessionTokenStore = KeychainSessionTokenStore(
        service: "app.demleme.email-link",
        account: "link-request"
    )

    func request() -> EmailLinkRequest? {
        item.token().flatMap { try? JSONDecoder().decode(EmailLinkRequest.self, from: Data($0.utf8)) }
    }

    func save(_ request: EmailLinkRequest) {
        guard let data = try? JSONEncoder().encode(request), let text = String(data: data, encoding: .utf8) else {
            return
        }
        item.save(text)
    }

    func clear() {
        item.clear()
    }
}
