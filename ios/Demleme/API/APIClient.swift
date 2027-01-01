import Foundation
import HTTPTypes
import OpenAPIRuntime
import OpenAPIURLSession
import Synchronization

/// Per-request headers a caller can set. They travel in a task-local value, so the generated
/// operations stay unchanged and the values never leak to other requests.
public struct APIRequestContext: Sendable, Equatable {
    public var idempotencyKey: String?
    public var ifMatch: String?
    /// Replaces the request body. A merge patch with an explicit `null` needs it: the generated
    /// types leave an empty optional out.
    public var bodyOverride: Data?
    /// The session token of this request, in place of the saved one. The end of a session needs
    /// it when the device removed the token first.
    public var sessionToken: String?
    /// Percent-encoded query (`name=value`) that goes after the query of the operation. It is for a
    /// parameter that the generated operation does not have.
    public var addedQuery: String?

    @TaskLocal static var current = APIRequestContext()
}

/// Keeps the raw bytes of one successful response. The generated types drop some nullable objects
/// (`oneOf` with `null`), so a caller that needs them reads the JSON itself. Set it with
/// `APIClient.capturing(_:operation:)`; it is only filled for the operations inside that call.
public final class APIResponseCapture: Sendable {
    private let stored = Mutex<Data?>(nil)
    private let storedETag = Mutex<String?>(nil)
    private let storedError = Mutex<Data?>(nil)

    public init() {}

    /// Raw body of the last error response, if any. A `422` body names the rejected fields.
    public var errorBody: Data? { storedError.withLock { $0 } }

    /// Raw body of the last successful response, if any.
    public var data: Data? { stored.withLock { $0 } }

    /// `ETag` header of the last successful response, if any. Use it as `If-Match` on a write.
    public var etag: String? { storedETag.withLock { $0 } }

    func store(_ data: Data) {
        stored.withLock { $0 = data }
    }

    func store(errorBody: Data) {
        storedError.withLock { $0 = errorBody }
    }

    func store(etag: String?) {
        storedETag.withLock { $0 = etag }
    }

    @TaskLocal static var current: APIResponseCapture?
}

/// Adds the common headers (same set as `web/src/api/client.ts`) and maps error responses to `APIError`.
public struct APIHeadersMiddleware: ClientMiddleware {
    static let requestIdName = HTTPField.Name("X-Request-Id")!
    static let idempotencyKeyName = HTTPField.Name("Idempotency-Key")!
    static let ifMatchName = HTTPField.Name("If-Match")!
    static let authorizationName = HTTPField.Name("Authorization")!
    static let maxErrorBodyBytes = 1 << 20
    static let maxCapturedBodyBytes = 8 << 20

    private let languageProvider: @Sendable () -> String
    private let makeRequestId: @Sendable () -> String
    private let tokenProvider: @Sendable () -> String?
    /// Removes the saved token when it is still the given token (the one the request sent).
    private let clearToken: @Sendable (String) -> Void

    public init(
        languageProvider: @escaping @Sendable () -> String = { APIClient.currentLanguage() },
        makeRequestId: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() },
        tokenProvider: @escaping @Sendable () -> String? = {
            KeychainSessionTokenStore.shared.token()
        },
        clearToken: @escaping @Sendable (String) -> Void = { sent in
            APIHeadersMiddleware.endSavedSession(token: sent)
        }
    ) {
        self.languageProvider = languageProvider
        self.makeRequestId = makeRequestId
        self.tokenProvider = tokenProvider
        self.clearToken = clearToken
    }

    public func intercept(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL: URL,
        operationID: String,
        next: @Sendable (HTTPRequest, HTTPBody?, URL) async throws -> (HTTPResponse, HTTPBody?)
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var request = request
        let context = APIRequestContext.current
        request.headerFields[Self.requestIdName] = makeRequestId()
        request.headerFields[.acceptLanguage] = languageProvider()
        if let key = context.idempotencyKey { request.headerFields[Self.idempotencyKeyName] = key }
        if let etag = context.ifMatch { request.headerFields[Self.ifMatchName] = etag }
        if let query = context.addedQuery, let path = request.path {
            request.path = path + (path.contains("?") ? "&" : "?") + query
        }
        let sentToken = context.sessionToken ?? tokenProvider()
        if let sentToken {
            request.headerFields[Self.authorizationName] = "Bearer \(sentToken)"
        }

        let sentBody = context.bodyOverride.map { HTTPBody($0) } ?? body
        let (response, responseBody) = try await next(request, sentBody, baseURL)
        if response.status.code < 400 {
            APIResponseCapture.current?.store(etag: response.headerFields[.eTag])
            guard let capture = APIResponseCapture.current, let responseBody else { return (response, responseBody) }
            let data = try await Data(collecting: responseBody, upTo: Self.maxCapturedBodyBytes)
            capture.store(data)
            return (response, HTTPBody(data))
        }

        var data = Data()
        if let responseBody {
            data = (try? await Data(collecting: responseBody, upTo: Self.maxErrorBodyBytes)) ?? Data()
        }
        APIResponseCapture.current?.store(errorBody: data)
        if response.status.code == 401, let sentToken,
           Self.closesSession(operationID: operationID, errorBody: data) {
            clearToken(sentToken)
        }
        throw APIError.make(
            status: response.status.code,
            body: data,
            headerRequestId: response.headerFields[Self.requestIdName]
        )
    }

    /// Removes the saved token when it is still `token`, and tells the app shell that the
    /// session ended.
    public static func endSavedSession(token: String) {
        if KeychainSessionTokenStore.shared.clear(ifToken: token) {
            KeychainEmailLinkRequestStore.shared.clear()
            SessionMonitor.tokenCleared()
        }
    }

    /// True when a 401 answer means that the session token itself is not valid any more.
    ///
    /// The sign-in operations (`auth_*`) answer 401 for an expired e-mail link or an invalid
    /// provider token, and the identity link answers 401 for an invalid provider token. These
    /// answers carry a field issue (`errors`) and do not close the session. A 401 for a missing,
    /// expired or closed session carries no field issue.
    static func closesSession(operationID: String, errorBody: Data) -> Bool {
        if operationID.hasPrefix("auth_") { return false }
        guard let object = try? JSONSerialization.jsonObject(with: errorBody) as? [String: Any],
              let errors = object["errors"] as? [Any]
        else { return true }
        return errors.isEmpty
    }
}

/// Thin wrapper around the generated `Client`. It holds no business rule and does no calculation.
public struct APIClient: Sendable {
    /// The generated client. Call the contract operations on it.
    public let client: Client

    public init(
        serverURL: URL,
        transport: any ClientTransport,
        middleware: APIHeadersMiddleware = APIHeadersMiddleware()
    ) {
        client = Client(
            serverURL: serverURL,
            configuration: Configuration(dateTranscoder: RFC3339DateTranscoder()),
            transport: transport,
            middlewares: [middleware]
        )
    }

    /// Production client: base URL from `Info.plist`, `URLSession` transport.
    public init(infoDictionary: [String: Any]? = Bundle.main.infoDictionary) throws {
        let serverURL = try APIConfiguration.baseURL(infoDictionary: infoDictionary)
        self.init(serverURL: serverURL, transport: URLSessionTransport())
    }

    /// Runs `operation` with `Idempotency-Key` and/or `If-Match` set on the requests it sends.
    public static func withHeaders<T: Sendable>(
        idempotencyKey: String? = nil,
        ifMatch: String? = nil,
        addedQuery: String? = nil,
        operation: @Sendable () async throws -> T
    ) async rethrows -> T {
        try await APIRequestContext.$current.withValue(
            APIRequestContext(idempotencyKey: idempotencyKey, ifMatch: ifMatch, addedQuery: addedQuery),
            operation: operation
        )
    }

    /// Runs `operation` with `body` as the request body, and with `If-Match`.
    public static func withBody<T: Sendable>(
        _ body: Data,
        ifMatch: String? = nil,
        operation: @Sendable () async throws -> T
    ) async rethrows -> T {
        try await APIRequestContext.$current.withValue(
            APIRequestContext(ifMatch: ifMatch, bodyOverride: body),
            operation: operation
        )
    }

    /// Runs `operation` with `token` as the session, not with the saved token.
    public static func withSession<T: Sendable>(
        token: String,
        operation: @Sendable () async throws -> T
    ) async rethrows -> T {
        try await APIRequestContext.$current.withValue(
            APIRequestContext(sessionToken: token),
            operation: operation
        )
    }

    /// Runs `operation` and keeps the raw body of its successful response in `capture`.
    public static func capturing<T: Sendable>(
        _ capture: APIResponseCapture,
        operation: @Sendable () async throws -> T
    ) async rethrows -> T {
        try await APIResponseCapture.$current.withValue(capture, operation: operation)
    }

    /// Runs `operation` and returns the raw body of its successful response. It throws
    /// `missingData` when the response has no body. An error of `operation` comes first, so the
    /// caller checks the response status inside `operation`.
    public static func captureData(
        orThrow missingData: @autoclosure () -> any Error,
        operation: @Sendable () async throws -> Void
    ) async throws -> Data {
        let capture = APIResponseCapture()
        try await capturing(capture, operation: operation)
        guard let data = capture.data else { throw missingData() }
        return data
    }

    /// Language tag for `Accept-Language`, from the app locale.
    public static func currentLanguage() -> String {
        Locale.preferredLanguages.first ?? Locale.current.identifier(.bcp47)
    }
}

/// Date transcoder for the generated client. The server sends RFC 3339 times with and without
/// fractional seconds (`2026-12-22T10:00:00.123456Z` and `2026-12-22T10:00:00Z`). The default
/// `.iso8601` transcoder of the runtime does not accept fractional seconds, and
/// `.iso8601WithFractionalSeconds` does not accept a time without them. This transcoder accepts
/// both. It sends times with millisecond precision.
public struct RFC3339DateTranscoder: DateTranscoder {
    public init() {}

    // `ISO8601DateFormatter` is thread-safe (iOS 7 and later). Making one for each value is
    // slow: a long reading list has thousands of dates, so the transcoder keeps two.
    nonisolated(unsafe) private static let encoder: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    nonisolated(unsafe) private static let decoder: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        return formatter
    }()

    public func encode(_ date: Date) throws -> String {
        Self.encoder.string(from: date)
    }

    public func decode(_ string: String) throws -> Date {
        // RFC 3339 (section 5.6) also allows a lower-case `t` and `z`; the formatter does not.
        let (base, fraction) = Self.split(string.uppercased())
        guard let date = Self.decoder.date(from: base) else {
            throw DecodingError.dataCorrupted(
                .init(codingPath: [], debugDescription: "Expected an RFC 3339 date-time, got \(string)")
            )
        }
        return date.addingTimeInterval(fraction)
    }

    /// Removes the fractional seconds (`.123456`) from the time part and returns them as seconds.
    /// A value without fractional seconds comes back unchanged, with fraction 0.
    static func split(_ string: String) -> (base: String, fraction: TimeInterval) {
        guard let timeStart = string.firstIndex(where: { $0 == "T" || $0 == "t" }),
              let dot = string[timeStart...].firstIndex(of: ".")
        else { return (string, 0) }
        let digitsStart = string.index(after: dot)
        let digitsEnd = string[digitsStart...].firstIndex(where: { !$0.isASCII || !$0.isNumber })
            ?? string.endIndex
        let digits = string[digitsStart ..< digitsEnd]
        guard !digits.isEmpty, let fraction = TimeInterval("0." + digits) else { return (string, 0) }
        return (String(string[..<dot]) + String(string[digitsEnd...]), fraction)
    }
}

public extension JSONDecoder.DateDecodingStrategy {
    /// RFC 3339 dates with and without fractional seconds, for a caller that decodes a captured
    /// response body itself. Same rule as `RFC3339DateTranscoder`.
    static var rfc3339: JSONDecoder.DateDecodingStrategy {
        .custom { decoder in
            let container = try decoder.singleValueContainer()
            let text = try container.decode(String.self)
            do {
                return try RFC3339DateTranscoder().decode(text)
            } catch {
                throw DecodingError.dataCorruptedError(
                    in: container, debugDescription: "Expected an RFC 3339 date-time"
                )
            }
        }
    }
}
