import Foundation

/// API boundary of the recipe editor (E02) and the recipe reader. It holds no formula: the
/// figures come from `recipe_version_calculate` or from the stored `calc_summary`.
protocol RecipeEditorService: Sendable {
    /// What the caller may do. Read from the workspace session.
    func access() async -> RecipeEditorAccess
    func recipe(id: String) async throws -> RecipeHeader
    func version(id: String) async throws -> RecipeVersionDocument
    /// Starts a draft from the published version (`recipe_version_create`).
    func startDraft(recipeID: String) async throws -> RecipeVersionDocument
    /// Replaces the four line sections of a draft (`recipe_version_update`, `If-Match`).
    func save(
        versionID: String,
        etag: String,
        lines: [RecipeLineSection: [RecipeLine]]
    ) async throws -> RecipeVersionDocument
    /// Publishes a draft (`recipe_version_publish`, `If-Match` and `Idempotency-Key`).
    func publish(versionID: String, etag: String, changeNote: String?) async throws -> RecipeVersionDocument
    /// New amounts for a target (`recipe_version_adjust`). The server saves nothing.
    func adjust(versionID: String, target: RecipeAdjustTarget, value: Double) async throws -> RecipeAdjustment
    /// Server calculation of a version (`recipe_version_calculate`).
    func calculate(versionID: String) async throws -> [RecipeFigure]
    /// Server calculation with the fermentable shares (`recipe_version_calculate`).
    func calculateSummary(versionID: String) async throws -> RecipeCalculation
    /// Library ingredients of one kind whose name contains `query` (`ingredient_list`).
    func ingredients(kind: String, query: String) async throws -> [RecipeIngredientOption]
}

extension RecipeEditorService {
    /// A service that implements only `calculate` gives no shares.
    func calculateSummary(versionID: String) async throws -> RecipeCalculation {
        RecipeCalculation(
            figures: try await calculate(versionID: versionID),
            fermentableShares: [:]
        )
    }

    /// A service that implements only `calculateSummary` returns its figures.
    func calculate(versionID: String) async throws -> [RecipeFigure] {
        try await calculateSummary(versionID: versionID).figures
    }
}

enum RecipeEditorServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveRecipeEditorService: RecipeEditorService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys = RetryKeys.shared

    func access() async -> RecipeEditorAccess {
        RecipeEditorAccess.from(try? await workspace.context())
    }

    func recipe(id: String) async throws -> RecipeHeader {
        let workspaceID = try await requireWorkspace()
        let response = try await capture {
            let output = try await api.client.recipe_get(.init(path: .init(workspace_id: workspaceID, id: id)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try RecipeHeader.decode(response.data)
    }

    func version(id: String) async throws -> RecipeVersionDocument {
        let workspaceID = try await requireWorkspace()
        let response = try await capture {
            let output = try await api.client.recipe_version_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try RecipeVersionDocument.decode(response.data, etag: response.etag)
    }

    func startDraft(recipeID: String) async throws -> RecipeVersionDocument {
        let workspaceID = try await requireWorkspace()
        let body = Components.Schemas.NewDraft()
        let signature = try RetryKeys.Signature(
            operation: "recipe_version_create",
            workspaceID: workspaceID,
            ids: ["recipe_id": recipeID],
            body: body
        )
        let response: Captured = try await retryKeys.perform(signature) { key in
            try await capture(idempotencyKey: key) {
                let output = try await api.client.recipe_version_create(
                    .init(
                        path: .init(workspace_id: workspaceID, id: recipeID),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
        return try RecipeVersionDocument.decode(response.data, etag: response.etag)
    }

    func save(
        versionID: String,
        etag: String,
        lines: [RecipeLineSection: [RecipeLine]]
    ) async throws -> RecipeVersionDocument {
        let workspaceID = try await requireWorkspace()
        let body = try RecipeVersionPatch.make(lines)
        let response = try await capture(ifMatch: etag) {
            let output = try await api.client.recipe_version_update(
                .init(
                    path: .init(workspace_id: workspaceID, id: versionID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .application_merge_hyphen_patch_plus_json(body)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try RecipeVersionDocument.decode(response.data, etag: response.etag)
    }

    func publish(versionID: String, etag: String, changeNote: String?) async throws -> RecipeVersionDocument {
        let workspaceID = try await requireWorkspace()
        let body = Components.Schemas.PublishBody(change_note: changeNote)
        let signature = try RetryKeys.Signature(
            operation: "recipe_version_publish",
            workspaceID: workspaceID,
            ids: ["version_id": versionID, "etag": etag],
            body: body
        )
        let response: Captured = try await retryKeys.perform(signature) { key in
            try await capture(idempotencyKey: key, ifMatch: etag) {
                let output = try await api.client.recipe_version_publish(
                    .init(
                        path: .init(workspace_id: workspaceID, id: versionID),
                        headers: .init(If_hyphen_Match: etag, Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
        return try RecipeVersionDocument.decode(response.data, etag: response.etag)
    }

    func adjust(versionID: String, target: RecipeAdjustTarget, value: Double) async throws -> RecipeAdjustment {
        let workspaceID = try await requireWorkspace()
        let response = try await capture {
            let output = try await api.client.recipe_version_adjust(
                .init(
                    path: .init(workspace_id: workspaceID, id: versionID),
                    body: .json(.init(target: target, value: value))
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try RecipeAdjustment.decode(response.data)
    }

    func calculateSummary(versionID: String) async throws -> RecipeCalculation {
        let workspaceID = try await requireWorkspace()
        let response = try await capture {
            let output = try await api.client.recipe_version_calculate(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let object = try JSONSerialization.jsonObject(with: response.data) as? [String: Any] else {
            throw RecipeEditorServiceError.unreadableResponse
        }
        return RecipeCalculation(summary: object)
    }

    func ingredients(kind: String, query: String) async throws -> [RecipeIngredientOption] {
        let workspaceID = try await requireWorkspace()
        var request = Operations.ingredient_list.Input.Query()
        request.kind = kind
        request.q = query.isEmpty ? nil : query
        request.limit = 50
        let requestQuery = request
        let response = try await capture {
            let output = try await api.client.ingredient_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let page = try JSONSerialization.jsonObject(with: response.data) as? [String: Any],
              let items = page["items"] as? [[String: Any]]
        else {
            throw RecipeEditorServiceError.unreadableResponse
        }
        return items.compactMap { item in
            guard let id = item["id"] as? String, let name = item["name"] as? String else { return nil }
            return RecipeIngredientOption(id: id, name: name)
        }
    }
}

private extension LiveRecipeEditorService {
    struct Captured: Sendable {
        let data: Data
        let etag: String?
    }

    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw RecipeEditorServiceError.noWorkspace
        }
        return workspaceID
    }

    /// Runs one operation and keeps the raw body and the `ETag`. The generated types drop the
    /// version body (`type: object`), so the editor reads the JSON itself.
    ///
    /// The generated client percent-encodes header values (an `ETag` has quotes), so the
    /// `If-Match` and `Idempotency-Key` values also go through `APIClient.withHeaders`: the
    /// middleware then sends them as they are.
    func capture(
        idempotencyKey: String? = nil,
        ifMatch: String? = nil,
        _ operation: @escaping @Sendable () async throws -> Void
    ) async throws -> Captured {
        let response = APIResponseCapture()
        try await APIClient.withHeaders(idempotencyKey: idempotencyKey, ifMatch: ifMatch) {
            try await APIClient.capturing(response) {
                try await operation()
            }
        }
        guard let data = response.data else { throw RecipeEditorServiceError.unreadableResponse }
        return Captured(data: data, etag: response.etag)
    }
}

/// Builds the `VersionInput` merge patch with the four line sections.
enum RecipeVersionPatch {
    static func make(_ lines: [RecipeLineSection: [RecipeLine]]) throws -> Components.Schemas.VersionInput {
        Components.Schemas.VersionInput(
            fermentables: try decode(
                lines[.fermentables] ?? [],
                section: .fermentables,
                as: Components.Schemas.FermentableLine.self
            ),
            hops: try decode(lines[.hops] ?? [], section: .hops, as: Components.Schemas.HopLine.self),
            miscs: try decode(lines[.miscs] ?? [], section: .miscs, as: Components.Schemas.MiscLine.self),
            yeasts: try decode(lines[.yeasts] ?? [], section: .yeasts, as: Components.Schemas.YeastLine.self)
        )
    }

    /// Turns the line objects into the generated line type, so every server field goes back unchanged.
    static func decode<Line: Decodable>(
        _ lines: [RecipeLine],
        section: RecipeLineSection,
        as _: Line.Type
    ) throws -> [Line] {
        let decoder = JSONDecoder()
        return try lines.map { line in
            let data = try JSONSerialization.data(withJSONObject: line.payload(for: section))
            return try decoder.decode(Line.self, from: data)
        }
    }
}
