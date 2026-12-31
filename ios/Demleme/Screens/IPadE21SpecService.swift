import Foundation

// E21 target ranges of a recipe (#2305, #2323). The server checks each value and the permission.
// The generated client maps these operations: batch_get (recipe of the batch), qualityspec_list,
// qualityspec_create, qualityspec_update, qualityspec_delete.

struct QualitySpec: Equatable, Identifiable, Sendable {
    let id: String
    let recipeID: String
    let parameter: String
    let minimum: Double?
    let maximum: Double?
    let notes: String?
    let version: Int
}

/// The target ranges of the recipe of one batch.
struct QualitySpecSet: Equatable, Sendable {
    let recipeID: String
    let specs: [QualitySpec]
}

struct QualitySpecValues: Equatable, Sendable {
    let minimum: Double?
    let maximum: Double?
    let notes: String?
}

protocol IPadE21SpecService: Sendable {
    /// `nil`: the user cannot change the target ranges (`release.approve`).
    func load(batchID: String) async throws -> QualitySpecSet?
    func create(recipeID: String, parameter: String, values: QualitySpecValues) async throws
    func update(_ spec: QualitySpec, values: QualitySpecValues) async throws
    func delete(_ spec: QualitySpec) async throws
}

struct LiveIPadE21SpecService: IPadE21SpecService {
    static let permission = "release.approve"

    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func load(batchID: String) async throws -> QualitySpecSet? {
        guard let context = try await workspace.context() else { throw ProductScreenServiceError.noWorkspace }
        guard context.permissions.contains(Self.permission) else { return nil }
        let recipeID = try await recipeID(workspaceID: context.id, batchID: batchID)
        let output = try await api.client.qualityspec_list(
            .init(path: .init(workspace_id: context.id, recipe_id: recipeID))
        )
        guard case let .ok(ok) = output else { throw ProductScreenServiceError.unreadableResponse }
        let specs = try ok.body.json.items.map { item in
            QualitySpec(
                id: item.id,
                recipeID: item.recipe_id,
                parameter: item.parameter,
                minimum: item.min,
                maximum: item.max,
                notes: item.notes,
                version: Int(item.version)
            )
        }
        return QualitySpecSet(recipeID: recipeID, specs: specs)
    }

    func create(recipeID: String, parameter: String, values: QualitySpecValues) async throws {
        let workspaceID = try await workspaceID()
        let body = Components.Schemas.NewQualitySpec(
            max: values.maximum, min: values.minimum, notes: values.notes, parameter: parameter
        )
        let signature = try RetryKeys.Signature(
            operation: "qualityspec_create", workspaceID: workspaceID, ids: ["recipe_id": recipeID], body: body
        )
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.qualityspec_create(
                    .init(
                        path: .init(workspace_id: workspaceID, recipe_id: recipeID),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func update(_ spec: QualitySpec, values: QualitySpecValues) async throws {
        let workspaceID = try await workspaceID()
        // An explicit `null` removes the value. The generated types leave an empty optional out.
        let patch: [String: Any] = [
            "min": values.minimum.map { $0 as Any } ?? NSNull(),
            "max": values.maximum.map { $0 as Any } ?? NSNull(),
            "notes": values.notes.map { $0 as Any } ?? NSNull(),
        ]
        let data = try JSONSerialization.data(withJSONObject: patch)
        let etag = "\"\(spec.version)\""
        try await APIClient.withBody(data, ifMatch: etag) {
            let output = try await api.client.qualityspec_update(
                .init(
                    path: .init(workspace_id: workspaceID, recipe_id: spec.recipeID, id: spec.id),
                    headers: .init(If_hyphen_Match: etag),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func delete(_ spec: QualitySpec) async throws {
        let workspaceID = try await workspaceID()
        let etag = "\"\(spec.version)\""
        try await APIClient.withHeaders(ifMatch: etag) {
            let output = try await api.client.qualityspec_delete(
                .init(
                    path: .init(workspace_id: workspaceID, recipe_id: spec.recipeID, id: spec.id),
                    headers: .init(If_hyphen_Match: etag)
                )
            )
            guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private func workspaceID() async throws -> String {
        guard let id = try await workspace.workspaceID() else { throw ProductScreenServiceError.noWorkspace }
        return id
    }

    private func recipeID(workspaceID: String, batchID: String) async throws -> String {
        let output = try await api.client.batch_get(.init(path: .init(workspace_id: workspaceID, id: batchID)))
        guard case let .ok(ok) = output else { throw ProductScreenServiceError.unreadableResponse }
        return try ok.body.json.recipe_id
    }
}
