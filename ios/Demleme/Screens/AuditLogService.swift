import Foundation

/// One audit entry as the server sends it (`audit_list`).
struct AuditLogRow: Equatable, Identifiable, Sendable {
    let id: String
    /// RFC 3339 text of the server. The view formats it for the device.
    let occurredAt: String
    let actorName: String
    let action: String
    let resourceType: String
    let summary: String
}

/// One page of the audit log. `nextCursor` is `nil` on the last page.
struct AuditLogPage: Equatable, Sendable {
    let rows: [AuditLogRow]
    let nextCursor: String?
}

protocol AuditLogService: Sendable {
    func page(cursor: String?) async throws -> AuditLogPage
}

/// E42 reads the audit log only. The server checks `workspace.manage`.
struct LiveAuditLogService: AuditLogService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func page(cursor: String?) async throws -> AuditLogPage {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let api = api
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.audit_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(cursor: cursor, limit: 50))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try Self.decode(data)
    }

    static func decode(_ data: Data) throws -> AuditLogPage {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        let page: Page
        do {
            page = try decoder.decode(Page.self, from: data)
        } catch {
            throw ProductScreenServiceError.unreadableResponse
        }
        let rows = page.items.map {
            AuditLogRow(
                id: $0.id,
                occurredAt: $0.occurredAt,
                actorName: $0.actor.displayName,
                action: $0.action,
                resourceType: $0.resourceType,
                summary: $0.summary
            )
        }
        return AuditLogPage(rows: rows, nextCursor: page.nextCursor)
    }

    private struct Page: Decodable {
        let items: [Item]
        let nextCursor: String?
    }

    private struct Item: Decodable {
        let id: String
        let occurredAt: String
        let actor: Actor
        let action: String
        let resourceType: String
        let summary: String
    }

    private struct Actor: Decodable {
        let displayName: String
    }
}
