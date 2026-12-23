import Foundation

/// A time-limited support access grant. The server decides what the grant opens.
struct SupportGrant: Identifiable, Equatable, Sendable, Decodable {
    let id: UUID
    let startsAt: Date
    let endsAt: Date
    let revokedAt: Date?
    let requestId: UUID?
    let emergency: Bool
}

/// One operation of the support team in the workspace.
struct SupportStaffAction: Equatable, Sendable, Decodable {
    let action: String
    let staffRole: String
    let at: Date
    let reason: String
}

struct SupportAccessHistory: Equatable, Sendable, Decodable {
    let grants: [SupportGrant]
    let actions: [SupportStaffAction]
}

/// `supportaccess_list`, `supportgrant_create` and `supportgrant_revoke`.
protocol SupportAccessService: Sendable {
    func history() async throws -> SupportAccessHistory
    func createGrant(hours: Int, requestID: UUID?) async throws
    func revokeGrant(id: UUID) async throws
}

struct LiveSupportAccessService: SupportAccessService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func history() async throws -> SupportAccessHistory {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.supportaccess_list(.init(path: .init(workspace_id: workspaceID)))
        }
        guard case .ok = output, let data = capture.data else { throw SupportServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .rfc3339
        do {
            return try decoder.decode(SupportAccessHistory.self, from: data)
        } catch {
            throw SupportServiceError.unreadableResponse
        }
    }

    func createGrant(hours: Int, requestID: UUID?) async throws {
        let workspaceID = try await requireWorkspace()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await api.client.supportgrant_create(
                .init(
                    path: .init(workspace_id: workspaceID),
                    headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                    body: .json(.init(hours: Int32(hours), request_id: requestID?.uuidString.lowercased()))
                )
            )
        }
        guard case .created = output else { throw SupportServiceError.unreadableResponse }
    }

    func revokeGrant(id: UUID) async throws {
        let workspaceID = try await requireWorkspace()
        let output = try await api.client.supportgrant_revoke(
            .init(path: .init(workspace_id: workspaceID, id: id.uuidString.lowercased()))
        )
        guard case .noContent = output else { throw SupportServiceError.unreadableResponse }
    }

    private func requireWorkspace() async throws -> String {
        guard let id = try await workspace.workspaceID() else { throw SupportServiceError.noWorkspace }
        return id
    }
}
