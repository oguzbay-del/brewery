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

/// A recipe whose versions the approval box reads.
struct IPadE20RecipeRef: Equatable, Sendable {
    let id: String
    let name: String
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
    /// Recipes to read. The spec has no global approval-queue read, so the caller passes them.
    // TODO: Replace this list with the global approval-queue read when the API adds it (#1009).
    let recipes: [IPadE20RecipeRef]

    init(api: APIClient, workspace: WorkspaceResolver? = nil, recipes: [IPadE20RecipeRef] = []) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.recipes = recipes
    }

    func pendingVersions() async throws -> [IPadE20PendingVersion] {
        let workspaceID = try await requireWorkspace()
        var versions: [IPadE20PendingVersion] = []
        for recipe in recipes {
            let data = try await read {
                let output = try await api.client.recipe_version_list(
                    .init(path: .init(workspace_id: workspaceID, id: recipe.id))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
            versions += try Self.decodePendingVersions(data, recipeName: recipe.name)
        }
        return versions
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
    private static func decodePendingVersions(_ data: Data, recipeName: String) throws -> [IPadE20PendingVersion] {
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
        return records.compactMap { IPadE20PendingVersion(json: $0, recipeName: recipeName) }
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
    private static let versionKeys = ["version", "version_number", "content_version"]
    private static let statusKeys = ["review_status", "status", "stage"]
    private static let dateKeys = ["updated_at", "approved_at", "reviewed_at", "created_at"]

    init?(json object: [String: Any], recipeName: String) {
        guard let id = Self.text(object["id"]) else { return nil }
        self.init(
            id: id,
            recipeName: recipeName,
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
