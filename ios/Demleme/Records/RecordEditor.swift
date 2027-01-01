import Foundation

/// Changes and deletes the records of one kind. Each write sends the record version in `If-Match`.
struct RecordEditor: Sendable {
    /// True when the session has the permission. The server checks each write again.
    let canEdit: @Sendable () async -> Bool
    let update: @Sendable (_ id: String, _ version: Int, _ fields: [String: RecordValue]) async throws -> Void
    let delete: @Sendable (_ id: String, _ version: Int) async throws -> Void

    static func allows(_ permission: String, in workspace: WorkspaceResolver) async -> Bool {
        let context = try? await workspace.context()
        return context?.permissions.contains(permission) ?? false
    }
}

extension RecordEditor {
    /// `vessels_update` and `vessels_delete`.
    static func vessels(api: APIClient, workspace: WorkspaceResolver) -> RecordEditor {
        RecordEditor(
            canEdit: { await RecordEditor.allows("settings.equipment", in: workspace) },
            update: { id, version, fields in
                let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
                let body = try RecordPatch.data(fields)
                try await APIClient.withBody(body, ifMatch: RecordPatch.etag(version)) {
                    let output = try await api.client.vessels_update(
                        .init(
                            path: .init(workspace_id: workspaceID, id: id),
                            body: .application_merge_hyphen_patch_plus_json(.init())
                        )
                    )
                    guard case .ok = output else { throw APIError.unexpected(status: 0) }
                }
            },
            delete: { id, version in
                let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
                try await APIClient.withHeaders(ifMatch: RecordPatch.etag(version)) {
                    let output = try await api.client.vessels_delete(
                        .init(path: .init(workspace_id: workspaceID, id: id))
                    )
                    guard case .noContent = output else { throw APIError.unexpected(status: 0) }
                }
            }
        )
    }

    /// `equipment_update` and `equipment_delete`.
    static func equipment(api: APIClient, workspace: WorkspaceResolver) -> RecordEditor {
        RecordEditor(
            canEdit: { await RecordEditor.allows("settings.equipment", in: workspace) },
            update: { id, version, fields in
                let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
                let body = try RecordPatch.data(fields)
                try await APIClient.withBody(body, ifMatch: RecordPatch.etag(version)) {
                    let output = try await api.client.equipment_update(
                        .init(
                            path: .init(workspace_id: workspaceID, id: id),
                            body: .application_merge_hyphen_patch_plus_json(.init())
                        )
                    )
                    guard case .ok = output else { throw APIError.unexpected(status: 0) }
                }
            },
            delete: { id, version in
                let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
                try await APIClient.withHeaders(ifMatch: RecordPatch.etag(version)) {
                    let output = try await api.client.equipment_delete(
                        .init(path: .init(workspace_id: workspaceID, id: id))
                    )
                    guard case .noContent = output else { throw APIError.unexpected(status: 0) }
                }
            }
        )
    }
}

/// Reads all pages of a list.
enum RecordPages {
    /// A longer list shows its first pages only.
    static let maxPages = 20

    /// `read` sends one request for one cursor.
    static func all<Item: Decodable & Sendable>(
        _: Item.Type,
        read: @escaping @Sendable (_ cursor: String?) async throws -> Void
    ) async throws -> [Item] {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        var items: [Item] = []
        var cursor: String?
        for _ in 0..<maxPages {
            let current = cursor
            let data = try await PhoneLiveRead.capture { try await read(current) }
            let page = try decoder.decode(RecordPage<Item>.self, from: data)
            items += page.items
            cursor = page.nextCursor
            if cursor == nil || cursor == current { break }
        }
        return items
    }
}

private struct RecordPage<Item: Decodable>: Decodable {
    let items: [Item]
    let nextCursor: String?
}
