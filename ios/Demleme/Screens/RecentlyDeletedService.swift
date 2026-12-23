import Foundation
import OpenAPIRuntime

/// One record in the trash (`trash_list`). The server decides how long a restore works.
struct RecentlyDeletedItem: Equatable, Identifiable, Sendable {
    let id: String
    /// `recipe`, `batch`, `ingredient` or `equipment`.
    let kind: String
    let name: String
    let deletedAt: Date
    let restorableUntil: Date
}

struct RecentlyDeletedPage: Equatable, Sendable {
    let items: [RecentlyDeletedItem]
    let nextCursor: String?
}

protocol RecentlyDeletedService: Sendable {
    func page(cursor: String?) async throws -> RecentlyDeletedPage
    func restore(kind: String, id: String) async throws
}

struct LiveRecentlyDeletedService: RecentlyDeletedService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func page(cursor: String?) async throws -> RecentlyDeletedPage {
        let workspaceID = try await requireWorkspace()
        var query = Operations.trash_list.Input.Query()
        query.limit = 50
        query.cursor = cursor
        let requestQuery = query
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.trash_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try RecentlyDeletedDecoding.decodePage(from: data)
    }

    func restore(kind: String, id: String) async throws {
        let workspaceID = try await requireWorkspace()
        let output = try await api.client.trash_restore(
            .init(path: .init(workspace_id: workspaceID, kind: kind, id: id))
        )
        guard case .ok = output else {
            throw ProductScreenServiceError.unreadableResponse
        }
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        return workspaceID
    }
}

enum RecentlyDeletedDecoding {
    static func decodePage(from data: Data) throws -> RecentlyDeletedPage {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .rfc3339
        do {
            let page = try decoder.decode(PageDTO.self, from: data)
            return RecentlyDeletedPage(items: page.items.map(\.result), nextCursor: page.nextCursor)
        } catch {
            throw ProductScreenServiceError.unreadableResponse
        }
    }

    private struct PageDTO: Decodable {
        let items: [ItemDTO]
        let nextCursor: String?

        private enum CodingKeys: String, CodingKey {
            case items
            case nextCursor = "next_cursor"
        }
    }

    private struct ItemDTO: Decodable {
        let id: String
        let kind: String
        let name: String
        let deletedAt: Date
        let restorableUntil: Date

        private enum CodingKeys: String, CodingKey {
            case id, kind, name
            case deletedAt = "deleted_at"
            case restorableUntil = "restorable_until"
        }

        var result: RecentlyDeletedItem {
            RecentlyDeletedItem(
                id: id,
                kind: kind,
                name: name,
                deletedAt: deletedAt,
                restorableUntil: restorableUntil
            )
        }
    }
}
