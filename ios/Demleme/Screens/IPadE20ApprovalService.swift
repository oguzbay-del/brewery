import Foundation

/// One recipe version in the E20 approval box.
///
/// The server sends the status and the timestamp. This type only shows them.
struct IPadE20PendingVersion: Identifiable, Equatable, Sendable {
    let id: String
    let recipeName: String
    let version: String
    let status: String
    let updatedAt: String?
}

/// The four review actions of E20.
enum IPadE20Action: String, CaseIterable, Equatable, Sendable {
    case submitReview
    case approve
    case reject
    case release
}

protocol IPadE20ApprovalService: Sendable {
    func pendingVersions() async throws -> [IPadE20PendingVersion]
    func submitReview(versionID: String) async throws
    func approve(versionID: String) async throws
    func reject(versionID: String) async throws
    func release(versionID: String) async throws
}

enum IPadE20ApprovalServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    /// The server answered 501 or 503. The review route is not complete yet.
    case routeNotReady
}

struct LiveIPadE20ApprovalService: IPadE20ApprovalService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func pendingVersions() async throws -> [IPadE20PendingVersion] {
        let workspaceID = try await requireWorkspace()
        let data = try await read {
            var query = Operations.recipe_version_list.Input.Query()
            query.limit = 50
            let output = try await api.client.recipe_version_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decodePendingVersions(data)
    }

    func submitReview(versionID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await send {
            _ = try await api.client.recipe_version_submit_review(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
        }
    }

    func approve(versionID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await send {
            _ = try await api.client.recipe_version_approve(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
        }
    }

    func reject(versionID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await send {
            _ = try await api.client.recipe_version_reject(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
        }
    }

    func release(versionID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await send {
            _ = try await api.client.recipe_version_release(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
        }
    }
}

private extension LiveIPadE20ApprovalService {
    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE20ApprovalServiceError.noWorkspace
        }
        return workspaceID
    }

    /// Runs one action call. The action does not need a response body.
    /// A 501 or 503 answer is not success: it becomes `routeNotReady`.
    private func send(_ operation: @escaping @Sendable () async throws -> Void) async throws {
        do {
            let response = APIResponseCapture()
            try await APIClient.capturing(response) {
                try await operation()
            }
        } catch {
            throw Self.serviceError(error)
        }
    }

    /// Runs one read call and returns the raw response body.
    private func read(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await operation()
            }
        } catch {
            throw Self.serviceError(error)
        }
        guard let data = response.data else {
            throw IPadE20ApprovalServiceError.unreadableResponse
        }
        return data
    }

    private static func serviceError(_ error: any Error) -> any Error {
        if let serviceError = error as? IPadE20ApprovalServiceError {
            return serviceError
        }
        if let status = APIError.unwrap(error)?.status, status == 501 || status == 503 {
            return IPadE20ApprovalServiceError.routeNotReady
        }
        return error
    }
}

private extension LiveIPadE20ApprovalService {
    private static func decodePendingVersions(_ data: Data) throws -> [IPadE20PendingVersion] {
        let object = try JSONSerialization.jsonObject(with: data)
        let records: [[String: Any]]
        if let page = object as? [String: Any] {
            guard let items = firstArray(in: page) else {
                throw IPadE20ApprovalServiceError.unreadableResponse
            }
            records = items
        } else if let items = object as? [[String: Any]] {
            records = items
        } else {
            throw IPadE20ApprovalServiceError.unreadableResponse
        }
        return records.compactMap { IPadE20PendingVersion(json: $0) }
    }

    /// A page names its records with one of these keys.
    private static func firstArray(in page: [String: Any]) -> [[String: Any]]? {
        for key in ["items", "versions", "recipe_versions"] {
            if let records = page[key] as? [[String: Any]] {
                return records
            }
        }
        return nil
    }
}

private extension IPadE20PendingVersion {
    private static let nameKeys = ["recipe_name", "name", "title"]
    private static let versionKeys = ["version", "version_number", "content_version"]
    private static let statusKeys = ["review_status", "status", "stage"]
    private static let dateKeys = ["updated_at", "reviewed_at", "created_at"]

    init?(json object: [String: Any]) {
        guard let id = Self.text(object["id"]) else { return nil }
        self.init(
            id: id,
            recipeName: Self.first(object, keys: Self.nameKeys) ?? id,
            version: Self.first(object, keys: Self.versionKeys) ?? "",
            status: Self.first(object, keys: Self.statusKeys) ?? "",
            updatedAt: Self.first(object, keys: Self.dateKeys)
        )
    }

    private static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = text(object[key]) {
                return value
            }
        }
        return nil
    }

    /// Display text only. This is no calculation.
    private static func text(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            value.isEmpty ? nil : value
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default:
            nil
        }
    }
}
