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
    func reject(versionID: String, reason: String) async throws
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

    /// Versions in review and approved versions that wait for release (`recipe_review_queue`, #1171).
    func pendingVersions() async throws -> [IPadE20PendingVersion] {
        let workspaceID = try await requireWorkspace()
        let data = try await read {
            let output = try await api.client.recipe_review_queue(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decodeQueue(data)
    }

    func submitReview(versionID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await write(versionID: versionID, workspaceID: workspaceID) { etag in
            _ = try await api.client.recipe_version_submit_review(
                .init(
                    path: .init(workspace_id: workspaceID, id: versionID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .json(.init())
                )
            )
        }
    }

    func approve(versionID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await write(versionID: versionID, workspaceID: workspaceID) { etag in
            _ = try await api.client.recipe_version_approve(
                .init(
                    path: .init(workspace_id: workspaceID, id: versionID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .json(.init())
                )
            )
        }
    }

    func reject(versionID: String, reason: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await write(versionID: versionID, workspaceID: workspaceID) { etag in
            _ = try await api.client.recipe_version_reject(
                .init(
                    path: .init(workspace_id: workspaceID, id: versionID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .json(.init(reason: reason))
                )
            )
        }
    }

    func release(versionID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await write(versionID: versionID, workspaceID: workspaceID) { etag in
            _ = try await api.client.recipe_version_release(
                .init(
                    path: .init(workspace_id: workspaceID, id: versionID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .json(.init())
                )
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

    /// Reads the current `ETag` of a version. A write needs it as `If-Match`.
    private func currentETag(versionID: String, workspaceID: String) async throws -> String {
        let capture = APIResponseCapture()
        _ = try await APIClient.capturing(capture) {
            try await api.client.recipe_version_get(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
        }
        guard let etag = capture.etag else {
            throw IPadE20ApprovalServiceError.unreadableResponse
        }
        return etag
    }

    /// Runs one action with `If-Match` from the version `ETag` and a new `Idempotency-Key`.
    /// A 501 or 503 answer is not success: it becomes `routeNotReady`.
    private func write(
        versionID: String,
        workspaceID: String,
        _ operation: @escaping @Sendable (String) async throws -> Void
    ) async throws {
        do {
            let etag = try await currentETag(versionID: versionID, workspaceID: workspaceID)
            let key = UUID().uuidString.lowercased()
            try await APIClient.withHeaders(idempotencyKey: key, ifMatch: etag) {
                try await operation(etag)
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
    /// Reads the `items` of `ReviewQueue`. An entry without a version ID is skipped.
    private static func decodeQueue(_ data: Data) throws -> [IPadE20PendingVersion] {
        guard
            let page = try JSONSerialization.jsonObject(with: data) as? [String: Any],
            let items = page["items"] as? [[String: Any]]
        else {
            throw IPadE20ApprovalServiceError.unreadableResponse
        }
        return items.compactMap(IPadE20PendingVersion.init(queueItem:))
    }
}

private extension IPadE20PendingVersion {
    /// One `ReviewQueueItem`: `review_state` is `in_review` or `approved`.
    init?(queueItem object: [String: Any]) {
        guard let id = Self.text(object["version_id"]) else { return nil }
        self.init(
            id: id,
            recipeName: Self.text(object["recipe_name"]) ?? "",
            version: Self.text(object["number"]) ?? "",
            status: Self.text(object["review_state"]) ?? "",
            updatedAt: Self.text(object["requested_at"])
        )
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
