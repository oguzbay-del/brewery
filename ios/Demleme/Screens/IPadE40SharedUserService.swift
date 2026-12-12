import Foundation

struct IPadE40SharedUser: Identifiable, Equatable, Sendable {
    let id: String
    let displayName: String
    let detail: String?
}

enum IPadE40SharedUserServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    case invalidPin
}

protocol IPadE40SharedUserService: Sendable {
    func members() async throws -> [IPadE40SharedUser]
    func switchUser(memberID: String, pin: String) async throws
}

struct LiveIPadE40SharedUserService: IPadE40SharedUserService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func members() async throws -> [IPadE40SharedUser] {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.shareddevices_members(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeMembers(data)
    }

    func switchUser(memberID: String, pin: String) async throws {
        let workspaceID = try await requireWorkspace()
        do {
            try await perform {
                _ = try await api.client.shareddevices_switch(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        body: .init(member_id: memberID, pin: pin)
                    )
                )
            }
        } catch {
            if let apiError = APIError.unwrap(error),
               apiError.status == 401 || apiError.status == 403 {
                throw IPadE40SharedUserServiceError.invalidPin
            }
            throw error
        }
    }
}

private extension LiveIPadE40SharedUserService {
    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE40SharedUserServiceError.noWorkspace
        }
        return workspaceID
    }

    private func decodeMembers(_ data: Data) throws -> [IPadE40SharedUser] {
        let object = try JSONSerialization.jsonObject(with: data)
        let records: [[String: Any]]
        if let page = object as? [String: Any] {
            if let list = page["members"] as? [[String: Any]] {
                records = list
            } else if let list = page["items"] as? [[String: Any]] {
                records = list
            } else {
                throw IPadE40SharedUserServiceError.unreadableResponse
            }
        } else if let list = object as? [[String: Any]] {
            records = list
        } else {
            throw IPadE40SharedUserServiceError.unreadableResponse
        }
        return records.compactMap(Self.member(from:))
    }

    private static func member(from object: [String: Any]) -> IPadE40SharedUser? {
        guard let id = object["id"] as? String else { return nil }
        let name = (object["display_name"] as? String)
            ?? (object["name"] as? String)
            ?? (object["email"] as? String)
            ?? id
        let detail = (object["role"] as? String) ?? (object["title"] as? String)
        return IPadE40SharedUser(id: id, displayName: name, detail: detail)
    }

    private func capture(
        _ operation: @escaping @Sendable () async throws -> Void
    ) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE40SharedUserServiceError.unreadableResponse
        }
        return data
    }

    private func perform(
        _ operation: @escaping @Sendable () async throws -> Void
    ) async throws {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
    }
}
