import Foundation

/// Uses `me_sessions_list` and `me_session_revoke` from the generated OpenAPI client.
/// The contract has no Idempotency-Key for these operations. Revoke returns 204.
struct LiveAccountSessionService: AccountSessionService {
    let api: APIClient

    func listSessions() async throws -> [AccountSessionSummary] {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.me_sessions_list(.init())
        }
        guard case .ok = output, let data = capture.data else {
            throw APIError.unexpected(status: 0)
        }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(SessionPageDTO.self, from: data).items.map(\.value)
        } catch {
            throw AccountAccessServiceError.unreadableResponse
        }
    }

    func revokeSession(id: UUID) async throws {
        let output = try await api.client.me_session_revoke(
            .init(path: .init(id: id.uuidString))
        )
        guard case .noContent = output else { throw APIError.unexpected(status: 0) }
    }
}

extension AccountAccessStore {
    /// Store wired to the live account and session operations.
    static func live(api: APIClient) -> AccountAccessStore {
        AccountAccessStore(
            service: LiveAccountAccessService(api: api),
            sessionService: LiveAccountSessionService(api: api)
        )
    }
}

private struct SessionPageDTO: Decodable {
    let items: [SessionDTO]
}

private struct SessionDTO: Decodable {
    let id: UUID
    let deviceName: String
    let lastActivityAt: Date
    let current: Bool

    var value: AccountSessionSummary {
        .init(id: id, deviceName: deviceName, lastSeenAt: lastActivityAt, isCurrent: current)
    }
}
