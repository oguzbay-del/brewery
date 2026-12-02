import Foundation

/// `ConnectedAppsService` on the generated API client (same pattern as `LiveScanService`).
struct LiveConnectedAppsService: ConnectedAppsService {
    let api: APIClient

    func list() async throws -> [ConnectedApp] {
        let data = try await responseData()
        return try Self.decode(data)
    }

    private func responseData() async throws -> Data {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.connected_app_list()
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        guard let data = capture.data else {
            throw ConnectedAppsServiceError.unreadableResponse
        }
        return data
    }

    private static func decode(_ data: Data) throws -> [ConnectedApp] {
        // The list is read from the raw JSON so the mapping does not depend on the
        // generated field naming. The OpenAPI uses snake_case keys.
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .iso8601
        guard let dto = try? decoder.decode(ConnectedAppsResponseDTO.self, from: data) else {
            throw ConnectedAppsServiceError.unreadableResponse
        }
        return dto.items.map { item in
            ConnectedApp(
                id: item.id,
                clientId: item.clientId,
                clientName: item.clientName,
                workspaceId: item.workspaceId,
                workspaceName: item.workspaceName,
                scopes: item.scopes,
                resource: item.resource,
                lastUsedAt: item.lastUsedAt,
                createdAt: item.createdAt
            )
        }
    }

    func revoke(grantID: UUID) async throws {
        let output = try await api.client.connected_app_revoke(path: .init(grant_id: grantID.uuidString))
        guard case .noContent = output else { throw APIError.unexpected(status: 0) }
    }

    func clearAll() async throws {
        let output = try await api.client.connected_app_clear()
        guard case .noContent = output else { throw APIError.unexpected(status: 0) }
    }
}

/// Wire shape of `GET /v1/me/connected-apps`: `{ "items": [ConnectedApp] }`.
private struct ConnectedAppsResponseDTO: Decodable {
    struct Item: Decodable {
        let id: UUID
        let clientId: String
        let clientName: String
        let workspaceId: UUID
        let workspaceName: String
        let scopes: [String]
        let resource: String
        let lastUsedAt: Date?
        let createdAt: Date
    }
    let items: [Item]
}
