import Foundation
import OpenAPIRuntime

/// Error thrown by the API client for every non-success response.
///
/// A response with an RFC 9457 problem body (`ProblemDetails` in the contract) becomes `.problem`.
/// Any other error body, for example an HTML page from a proxy, becomes `.unexpected`.
public enum APIError: Error, Sendable, Equatable {
    case problem(code: String, status: Int, requestId: String?, title: String?)
    case unexpected(status: Int)

    /// Stable problem code the app branches on. `nil` for `.unexpected`.
    public var code: String? {
        if case let .problem(code, _, _, _) = self { return code }
        return nil
    }

    public var status: Int {
        switch self {
        case let .problem(_, status, _, _), let .unexpected(status): status
        }
    }

    public var requestId: String? {
        if case let .problem(_, _, requestId, _) = self { return requestId }
        return nil
    }
}

/// Fields of `ProblemDetails` the client needs. The body is decoded here so the mapping
/// does not depend on generated type names.
private struct ProblemBody: Decodable {
    let code: String
    let status: Int?
    let title: String?
    let requestId: String?

    let errors: [Issue]?

    struct Issue: Decodable {
        let field: String?
        let code: String?
    }

    enum CodingKeys: String, CodingKey {
        case code, status, title, errors
        case requestId = "request_id"
    }

    /// The problem code. A `409 conflict` for a write that the server already committed, or
    /// for a CIP of a container in use, has its own reason in the field issue; the app branches
    /// on that reason.
    var reason: String {
        let reasons = [APIError.alreadySavedCode, APIError.containerInUseCode]
        if let reason = reasons.first(where: { reason in errors?.contains { $0.code == reason } == true }) {
            return reason
        }
        return isDuplicate ? APIError.duplicateCode : code
    }

    /// A `409` because another record has the same code, tax number or name.
    private var isDuplicate: Bool {
        let fields = ["/code", "/tax_number", "/name"]
        return code == "conflict" && errors?.contains {
            $0.code == APIError.duplicateCode && fields.contains($0.field ?? "")
        } == true
    }
}

extension APIError {
    /// Maps an error response to an `APIError`.
    /// - Parameters:
    ///   - status: HTTP status code of the response.
    ///   - body: Response body bytes (may be empty).
    ///   - headerRequestId: Value of the `X-Request-Id` response header, used when the body has none.
    static func make(status: Int, body: Data, headerRequestId: String?) -> APIError {
        guard let problem = try? JSONDecoder().decode(ProblemBody.self, from: body) else {
            return .unexpected(status: status)
        }
        return .problem(
            code: problem.reason,
            status: problem.status ?? status,
            requestId: problem.requestId ?? headerRequestId,
            title: problem.title
        )
    }
}

extension APIError {
    /// The server did the work of this `Idempotency-Key`, but the first answer is lost.
    static let alreadySavedCode = "work_already_committed"

    /// `cip_log_create`: a filled, out or retired container cannot be cleaned.
    static let containerInUseCode = "container_in_use"

    /// Another record has the same value.
    static let duplicateCode = "duplicate"

    /// True when the failed write is saved on the server.
    static func isAlreadySaved(_ error: any Error) -> Bool {
        unwrap(error)?.code == alreadySavedCode
    }

    /// True when the server refused the write and a repeat cannot succeed: a `4xx` other than a
    /// closed session (401), a timeout (408), a rate limit (429) or a first request that still
    /// runs (`idempotency_in_progress`).
    static func isFinalRefusal(_ error: any Error) -> Bool {
        guard let apiError = unwrap(error), apiError.code != "idempotency_in_progress" else { return false }
        let status = apiError.status
        return (400 ..< 500).contains(status) && ![401, 408, 429].contains(status)
    }

    /// Finds the `APIError` in an error from a generated operation. The generated client wraps
    /// an error that the middleware throws in a `ClientError`; this looks inside it.
    static func unwrap(_ error: any Error) -> APIError? {
        if let apiError = error as? APIError { return apiError }
        if let clientError = error as? ClientError { return unwrap(clientError.underlyingError) }
        return nil
    }
}
