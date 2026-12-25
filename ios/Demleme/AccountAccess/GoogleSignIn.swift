import CryptoKit
import Foundation

/// The values that a finished Google sign-in gives the app. The server checks the identity
/// token (signature, issuer, audience and nonce).
struct GoogleSignInCredential: Sendable, Equatable {
    let identityToken: String
}

/// The OAuth client of the iOS app at Google. The product owner makes the client id; without
/// one the app shows no Google button.
struct GoogleSignInConfiguration: Sendable, Equatable {
    /// Info.plist key with the client id of type iOS.
    static let clientIDKey = "GRISTORA_GOOGLE_CLIENT_ID"
    private static let suffix = ".apps.googleusercontent.com"
    private static let allowed = Set("abcdefghijklmnopqrstuvwxyz0123456789-")

    let clientID: String
    /// The reversed client id. Google sends the answer to this scheme and to no other app.
    let callbackScheme: String

    /// `nil` for an empty value, an unresolved build setting or a value that is not a client id.
    init?(clientID raw: String?) {
        guard let raw else { return nil }
        let value = raw.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard value.hasSuffix(Self.suffix) else { return nil }
        let name = value.dropLast(Self.suffix.count)
        guard !name.isEmpty, name.allSatisfy({ Self.allowed.contains($0) }) else { return nil }
        clientID = value
        callbackScheme = "com.googleusercontent.apps.\(name)"
    }

    var redirectURI: String { "\(callbackScheme):\(GoogleSignIn.callbackPath)" }

    /// The configured client, or `nil` when the app has none.
    static func current(infoDictionary: [String: Any]? = Bundle.main.infoDictionary) -> GoogleSignInConfiguration? {
        GoogleSignInConfiguration(clientID: infoDictionary?[clientIDKey] as? String)
    }
}

/// The secret values of one sign-in attempt. The app never stores or logs them.
struct GoogleSignInAttempt: Sendable, Equatable {
    /// PKCE code verifier (RFC 7636): only the app that started the attempt can use the code.
    let verifier: String
    /// Ties the answer to this attempt.
    let state: String
    /// The raw nonce of `POST /v1/auth/nonce`. Google copies it into the identity token as it is.
    let nonce: String

    init(verifier: String, state: String, nonce: String) {
        self.verifier = verifier
        self.state = state
        self.nonce = nonce
    }

    init(nonce: String) {
        self.init(verifier: Self.randomValue(), state: Self.randomValue(), nonce: nonce)
    }

    /// Code challenge of the method `S256`.
    var challenge: String {
        Base64URL.encode(Data(SHA256.hash(data: Data(verifier.utf8))))
    }

    /// 32 bytes of the system random generator as 43 base64url characters.
    static func randomValue() -> String {
        Base64URL.encode(SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) })
    }
}

/// OAuth 2.0 authorization code flow with PKCE for a native app (RFC 8252), without a Google
/// SDK. An iOS client has no client secret.
enum GoogleSignIn {
    static let callbackPath = "/oauth2redirect"
    private static let authorizeAddress = "https://accounts.google.com/o/oauth2/v2/auth"
    private static let tokenAddress = "https://oauth2.googleapis.com/token"
    private static let unreserved = CharacterSet(
        charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
    )

    /// The page that the system sheet opens.
    static func authorizationURL(
        _ configuration: GoogleSignInConfiguration,
        attempt: GoogleSignInAttempt
    ) throws -> URL {
        let query = encoded([
            ("response_type", "code"),
            ("client_id", configuration.clientID),
            ("redirect_uri", configuration.redirectURI),
            ("scope", "openid email profile"),
            ("state", attempt.state),
            ("nonce", attempt.nonce),
            ("code_challenge", attempt.challenge),
            ("code_challenge_method", "S256"),
            // The user selects the account, also when Safari has a Google session.
            ("prompt", "select_account"),
        ])
        guard let url = URL(string: "\(authorizeAddress)?\(query)") else { throw SignInCeremonyError.failed }
        return url
    }

    /// The authorization code of the answer. An answer to another address or with another
    /// state is a failure.
    static func authorizationCode(
        from url: URL,
        configuration: GoogleSignInConfiguration,
        state: String
    ) throws -> String {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false),
              components.scheme?.lowercased() == configuration.callbackScheme,
              components.path == callbackPath
        else { throw SignInCeremonyError.failed }
        let items = components.queryItems ?? []
        func value(_ name: String) -> String? {
            let found = items.filter { $0.name == name }
            return found.count == 1 ? found[0].value : nil
        }
        guard value("state") == state else { throw SignInCeremonyError.failed }
        if let error = value("error") {
            throw error == "access_denied" ? SignInCeremonyError.canceled : SignInCeremonyError.failed
        }
        guard let code = value("code"), !code.isEmpty else { throw SignInCeremonyError.failed }
        return code
    }

    /// The exchange of the code for the identity token.
    static func tokenRequest(
        code: String,
        configuration: GoogleSignInConfiguration,
        attempt: GoogleSignInAttempt
    ) throws -> URLRequest {
        guard let url = URL(string: tokenAddress) else { throw SignInCeremonyError.failed }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.httpBody = Data(encoded([
            ("grant_type", "authorization_code"),
            ("client_id", configuration.clientID),
            ("code", code),
            ("code_verifier", attempt.verifier),
            ("redirect_uri", configuration.redirectURI),
        ]).utf8)
        return request
    }

    /// The identity token of the token answer. The app ignores the access token.
    static func credential(from data: Data, status: Int) throws -> GoogleSignInCredential {
        guard status == 200,
              let answer = try? JSONDecoder().decode(GoogleTokenAnswer.self, from: data),
              !answer.identityToken.isEmpty
        else { throw SignInCeremonyError.failed }
        return GoogleSignInCredential(identityToken: answer.identityToken)
    }

    private static func encoded(_ fields: [(String, String)]) -> String {
        fields.map { name, value in
            "\(name)=\(value.addingPercentEncoding(withAllowedCharacters: unreserved) ?? "")"
        }
        .joined(separator: "&")
    }
}

/// The part of the token answer that the app reads.
private struct GoogleTokenAnswer: Decodable {
    let identityToken: String

    enum CodingKeys: String, CodingKey {
        case identityToken = "id_token"
    }
}

/// One Google sign-in: the system sheet, the state check and the code exchange. The two
/// outside calls are values, so tests run without a sheet and without the network.
@MainActor
struct GoogleSignInFlow {
    let configuration: GoogleSignInConfiguration
    /// Opens the page and returns the address that Google sends to the callback scheme.
    let authorize: @MainActor (_ page: URL, _ callbackScheme: String) async throws -> URL
    let send: @Sendable (URLRequest) async throws -> (Data, URLResponse)

    func credential(rawNonce: String) async throws -> GoogleSignInCredential {
        let attempt = GoogleSignInAttempt(nonce: rawNonce)
        let page = try GoogleSignIn.authorizationURL(configuration, attempt: attempt)
        let answer = try await authorize(page, configuration.callbackScheme)
        let code = try GoogleSignIn.authorizationCode(
            from: answer,
            configuration: configuration,
            state: attempt.state
        )
        let request = try GoogleSignIn.tokenRequest(code: code, configuration: configuration, attempt: attempt)
        let result: (data: Data, response: URLResponse)
        do {
            result = try await send(request)
        } catch {
            throw SignInCeremonyError.failed
        }
        let status = (result.response as? HTTPURLResponse)?.statusCode ?? 0
        return try GoogleSignIn.credential(from: result.data, status: status)
    }
}
