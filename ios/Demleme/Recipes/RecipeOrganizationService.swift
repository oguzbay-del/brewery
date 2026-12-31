import Foundation

/// A recipe folder or a tag, with the version for `If-Match`.
struct RecipeOrganizationItem: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let version: Int
}

enum RecipeOrganizationKind: String, CaseIterable, Identifiable, Sendable {
    case folder
    case tag

    var id: String { rawValue }
}

struct RecipeOrganization: Equatable, Sendable {
    let folders: [RecipeOrganizationItem]
    let tags: [RecipeOrganizationItem]

    func items(_ kind: RecipeOrganizationKind) -> [RecipeOrganizationItem] {
        kind == .folder ? folders : tags
    }
}

/// The recipe record without its content (`recipe_get`).
struct ManagedRecipe: Decodable, Equatable, Sendable {
    let id: String
    let name: String
    let version: Int
    let folderId: String?
    let tagIds: [String]
    let isFavorite: Bool
}

/// E11: the folder, tags, favorite mark, name and deletion of a recipe, and the folders and tags of
/// the workspace. The favorite mark is personal; the other writes need `recipe.edit`.
protocol RecipeOrganizationService: Sendable {
    func canEdit() async -> Bool
    func organization() async throws -> RecipeOrganization
    func recipe(id: String) async throws -> ManagedRecipe
    func updateRecipe(id: String, version: Int, fields: [String: RecordValue]) async throws
    func deleteRecipe(id: String, version: Int) async throws
    func setFavorite(_ isFavorite: Bool, recipeID: String) async throws
    func setTag(_ tagID: String, isOn: Bool, recipeID: String) async throws
    func create(_ kind: RecipeOrganizationKind, name: String) async throws
    func rename(_ kind: RecipeOrganizationKind, item: RecipeOrganizationItem, name: String) async throws
    func delete(_ kind: RecipeOrganizationKind, item: RecipeOrganizationItem) async throws
}

struct LiveRecipeOrganizationService: RecipeOrganizationService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys = RetryKeys.shared

    func canEdit() async -> Bool {
        await RecordEditor.allows("recipe.edit", in: workspace)
    }

    func organization() async throws -> RecipeOrganization {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let folders = try await RecordPages.all(RecipeOrganizationItem.self) { cursor in
            let output = try await api.client.folder_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(limit: 200, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let tags = try await RecordPages.all(RecipeOrganizationItem.self) { cursor in
            let output = try await api.client.tag_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(limit: 200, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return RecipeOrganization(folders: folders, tags: tags)
    }

    func recipe(id: String) async throws -> ManagedRecipe {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.recipe_get(.init(path: .init(workspace_id: workspaceID, id: id)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(ManagedRecipe.self, from: data)
    }

    func updateRecipe(id: String, version: Int, fields: [String: RecordValue]) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = try RecordPatch.data(fields)
        let etag = RecordPatch.etag(version)
        let api = api
        try await APIClient.withBody(body, ifMatch: etag) {
            let output = try await api.client.recipe_update(
                .init(
                    path: .init(workspace_id: workspaceID, id: id),
                    headers: .init(If_hyphen_Match: etag),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func deleteRecipe(id: String, version: Int) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let etag = RecordPatch.etag(version)
        let api = api
        try await APIClient.withHeaders(ifMatch: etag) {
            let output = try await api.client.recipe_delete(
                .init(
                    path: .init(workspace_id: workspaceID, id: id),
                    headers: .init(If_hyphen_Match: etag)
                )
            )
            guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func setFavorite(_ isFavorite: Bool, recipeID: String) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        if isFavorite {
            let output = try await api.client.recipefavorite_put(
                .init(path: .init(workspace_id: workspaceID, id: recipeID))
            )
            guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        } else {
            let output = try await api.client.recipefavorite_delete(
                .init(path: .init(workspace_id: workspaceID, id: recipeID))
            )
            guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func setTag(_ tagID: String, isOn: Bool, recipeID: String) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        if isOn {
            let output = try await api.client.recipetag_put(
                .init(path: .init(workspace_id: workspaceID, id: recipeID, tag_id: tagID))
            )
            guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        } else {
            let output = try await api.client.recipetag_delete(
                .init(path: .init(workspace_id: workspaceID, id: recipeID, tag_id: tagID))
            )
            guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

// MARK: - The folders and tags of the workspace

extension LiveRecipeOrganizationService {
    func create(_ kind: RecipeOrganizationKind, name: String) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let signature = RetryKeys.Signature(
            operation: "\(kind.rawValue)_create", workspaceID: workspaceID, values: ["name": name]
        )
        let api = api
        try await retryKeys.send(signature) { idempotencyKey in
            try await APIClient.withHeaders(idempotencyKey: idempotencyKey) { () async throws in
                switch kind {
                case .folder:
                    let output = try await api.client.folder_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(.init(name: name))
                        )
                    )
                    guard case .created = output else { throw APIError.unexpected(status: 0) }
                case .tag:
                    let output = try await api.client.tag_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(.init(name: name))
                        )
                    )
                    guard case .created = output else { throw APIError.unexpected(status: 0) }
                }
            }
        }
    }

    func rename(_ kind: RecipeOrganizationKind, item: RecipeOrganizationItem, name: String) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = try RecordPatch.data(["name": .text(name)])
        let api = api
        try await APIClient.withBody(body, ifMatch: RecordPatch.etag(item.version)) { () async throws in
            switch kind {
            case .folder:
                let output = try await api.client.folder_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: item.id),
                        body: .application_merge_hyphen_patch_plus_json(.init(name: name))
                    )
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            case .tag:
                let output = try await api.client.tag_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: item.id),
                        body: .application_merge_hyphen_patch_plus_json(.init(name: name))
                    )
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func delete(_ kind: RecipeOrganizationKind, item: RecipeOrganizationItem) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        try await APIClient.withHeaders(ifMatch: RecordPatch.etag(item.version)) { () async throws in
            switch kind {
            case .folder:
                let output = try await api.client.folder_delete(
                    .init(path: .init(workspace_id: workspaceID, id: item.id))
                )
                guard case .noContent = output else { throw APIError.unexpected(status: 0) }
            case .tag:
                let output = try await api.client.tag_delete(
                    .init(path: .init(workspace_id: workspaceID, id: item.id))
                )
                guard case .noContent = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }
}
