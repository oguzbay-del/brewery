import Foundation

/// The deletion request of the signed-in user (`AccountDeletionView` of the contract).
struct AccountDeletion: Equatable, Sendable {
    let requestedAt: Date
    /// The account can be deleted for good at or after this time.
    let purgeAt: Date
    /// The server sends `pending`, `cancelled` or a later state.
    let status: String

    var isPending: Bool { status == "pending" }
}

/// A refusal that the user can act on. The server names it in a field issue.
enum AccountDeletionProblem: Error, Equatable, Sendable {
    /// `409`: the only administrator of a Business workspace must give the role away first.
    case lastAdmin
    /// `403`: an administrator needs a passkey before a protected operation.
    case passkeyNeeded
    /// `409`: the waiting period is over, so the request cannot be cancelled.
    case gracePeriodEnded
    /// `404` on a cancel: there is no pending request.
    case nothingPending
}

protocol AccountDeletionService: Sendable {
    /// `nil` when there was never a request.
    func current() async throws -> AccountDeletion?
    /// The server closes every session after it accepts the request.
    func request(idempotencyKey: String) async throws -> AccountDeletion
    func cancel() async throws -> AccountDeletion
}

/// `GET`, `POST` and `DELETE /v1/me/deletion`.
struct LiveAccountDeletionService: AccountDeletionService {
    let api: APIClient

    func current() async throws -> AccountDeletion? {
        let capture = APIResponseCapture()
        do {
            _ = try await APIClient.capturing(capture) {
                try await api.client.account_deletion_get(.init())
            }
        } catch {
            // The body can be `null`. The generated type may refuse it, but the answer is valid
            // and the capture has it.
            guard capture.data != nil else { throw error }
        }
        return try Self.decode(AccountDeletionDTO?.self, from: capture)?.value
    }

    func request(idempotencyKey: String) async throws -> AccountDeletion {
        let capture = APIResponseCapture()
        do {
            _ = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.account_deletion_request(
                        .init(headers: .init(Idempotency_hyphen_Key: idempotencyKey))
                    )
                }
            }
        } catch {
            throw Self.problem(error, body: capture.errorBody)
        }
        return try Self.decode(AccountDeletionDTO.self, from: capture).value
    }

    func cancel() async throws -> AccountDeletion {
        let capture = APIResponseCapture()
        do {
            _ = try await APIClient.capturing(capture) {
                try await api.client.account_deletion_cancel(.init())
            }
        } catch {
            if APIError.unwrap(error)?.status == 404 { throw AccountDeletionProblem.nothingPending }
            throw Self.problem(error, body: capture.errorBody)
        }
        return try Self.decode(AccountDeletionDTO.self, from: capture).value
    }

    /// The known refusal in the field issues of a problem body, or the error itself.
    private static func problem(_ error: any Error, body: Data?) -> any Error {
        guard let body, let issues = try? JSONDecoder().decode(IssuesDTO.self, from: body) else { return error }
        for issue in issues.errors ?? [] {
            switch issue.code {
            case "last_admin": return AccountDeletionProblem.lastAdmin
            case "passkey_enrollment_required": return AccountDeletionProblem.passkeyNeeded
            case "grace_period_ended": return AccountDeletionProblem.gracePeriodEnded
            default: continue
            }
        }
        return error
    }

    private static func decode<T: Decodable>(_ type: T.Type, from capture: APIResponseCapture) throws -> T {
        guard let data = capture.data else { throw AccountAccessServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .rfc3339
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw AccountAccessServiceError.unreadableResponse
        }
    }
}

private struct AccountDeletionDTO: Decodable {
    let requestedAt: Date
    let purgeAt: Date
    let status: String

    var value: AccountDeletion {
        .init(requestedAt: requestedAt, purgeAt: purgeAt, status: status)
    }
}

private struct IssuesDTO: Decodable {
    struct Issue: Decodable {
        let code: String
    }

    let errors: [Issue]?
}
