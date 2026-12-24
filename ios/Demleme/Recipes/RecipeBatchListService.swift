import Foundation

struct RecipeListItem: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let isFavorite: Bool
}

struct BatchListItem: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let code: String
    let recipeId: String
    let stage: String
}

/// A folder or tag option for the recipe list filter.
///
/// This is a server value. The app does not change it.
struct RecipeBatchFilterOption: Equatable, Identifiable, Sendable {
    let id: String
    let label: String
}

struct RecipeBatchPage<Item: Equatable & Sendable>: Equatable, Sendable {
    let items: [Item]
    let nextCursor: String?
}

struct RecipeListFilters: Equatable, Sendable {
    var query = ""
    var favorite = false
    var folderID: String?
    var tagID: String?
    var kind: String?
}

struct BatchListFilters: Equatable, Sendable {
    var query = ""
    var stage: String?
    var recipeID: String?
    /// `id` or `-id` (newest first); `nil` uses the server order.
    var sort: String?
}

protocol RecipeBatchListService: Sendable {
    func recipes(workspaceID: String, filters: RecipeListFilters, cursor: String?) async throws
        -> RecipeBatchPage<RecipeListItem>
    func batches(workspaceID: String, filters: BatchListFilters, cursor: String?) async throws
        -> RecipeBatchPage<BatchListItem>
    /// Folder options for the recipe filter. The server returns them; the app does not filter.
    func folders(workspaceID: String) async throws -> [RecipeBatchFilterOption]
    /// Tag options for the recipe filter. The server returns them; the app does not filter.
    func tags(workspaceID: String) async throws -> [RecipeBatchFilterOption]
}

struct LiveRecipeBatchListService: RecipeBatchListService {
    let api: APIClient

    func recipes(workspaceID: String, filters: RecipeListFilters, cursor: String?) async throws
        -> RecipeBatchPage<RecipeListItem> {
        var query = Operations.recipe_list.Input.Query()
        query.q = filters.query.isEmpty ? nil : filters.query
        query.favorite = filters.favorite ? true : nil
        query.folder_id = filters.folderID
        query.tag_id = filters.tagID
        query.kind = filters.kind
        query.cursor = cursor
        let requestQuery = query
        let output = try await api.client.recipe_list(
            .init(path: .init(workspace_id: workspaceID), query: requestQuery)
        )
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        let page = try ok.body.json
        return RecipeBatchPage(
            items: page.items.map {
                RecipeListItem(id: $0.id, name: $0.name, isFavorite: $0.is_favorite)
            },
            nextCursor: page.next_cursor
        )
    }

    func batches(workspaceID: String, filters: BatchListFilters, cursor: String?) async throws
        -> RecipeBatchPage<BatchListItem> {
        var query = Operations.batch_list.Input.Query()
        query.q = filters.query.isEmpty ? nil : filters.query
        query.stage = filters.stage
        query.recipe_id = filters.recipeID
        query.sort = filters.sort
        query.cursor = cursor
        let requestQuery = query
        let output = try await api.client.batch_list(
            .init(path: .init(workspace_id: workspaceID), query: requestQuery)
        )
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        let page = try ok.body.json
        return RecipeBatchPage(
            items: page.items.map {
                BatchListItem(
                    id: $0.id,
                    name: $0.name,
                    code: $0.code,
                    recipeId: $0.recipe_id,
                    stage: $0.stage
                )
            },
            nextCursor: page.next_cursor
        )
    }

    func folders(workspaceID: String) async throws -> [RecipeBatchFilterOption] {
        let output = try await api.client.folder_list(
            .init(path: .init(workspace_id: workspaceID))
        )
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        let page = try ok.body.json
        return page.items.map { RecipeBatchFilterOption(id: $0.id, label: $0.name) }
    }

    func tags(workspaceID: String) async throws -> [RecipeBatchFilterOption] {
        let output = try await api.client.tag_list(
            .init(path: .init(workspace_id: workspaceID))
        )
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        let page = try ok.body.json
        return page.items.map { RecipeBatchFilterOption(id: $0.id, label: $0.name) }
    }
}
