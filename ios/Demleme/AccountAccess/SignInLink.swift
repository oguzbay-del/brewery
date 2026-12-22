import Foundation

/// The e-mail sign-in link as a universal link (E62).
///
/// The server mails `{web_base_url}/auth/email?token=...`. The web domain serves the
/// Apple app site association file for that path, so iOS opens the app when it is
/// installed and the web otherwise. The app then sends the token to
/// `POST /v1/auth/email/verify` with `client: ios`.
enum SignInLink {
    /// Info.plist key with the web host of the universal links (no scheme, no path).
    static let domainKey = "GRISTORA_APP_LINK_DOMAIN"

    /// The configured web host, or `nil` when it is missing.
    static func domain(infoDictionary: [String: Any]? = Bundle.main.infoDictionary) -> String? {
        guard let raw = infoDictionary?[domainKey] as? String else { return nil }
        let host = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return host.isEmpty || host.contains("$(") ? nil : host
    }

    /// The token of an e-mail sign-in link on `domain`, or `nil` for any other URL.
    static func emailToken(from url: URL, domain: String?) -> String? {
        guard let domain,
              let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              components.scheme?.lowercased() == "https",
              components.host?.lowercased() == domain,
              components.path == "/auth/email"
        else {
            return nil
        }
        let token = components.queryItems?.first { $0.name == "token" }?.value?
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard let token, !token.isEmpty, token.count <= 512 else { return nil }
        return token
    }
}
