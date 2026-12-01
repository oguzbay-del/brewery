import Foundation

struct RecipeListItem: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let isFavorite: Bool
}

struct BatchListItem: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let code: String
    let recipeId: String
    let stage: String
}

struct RecipeBatchPage<Item: Decodable & Equatable & Sendable>: Decodable, Equatable, Sendable {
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
}

protocol RecipeBatchListService: Sendable {
    func recipes(workspaceID: String, filters: RecipeListFilters, cursor: String?) async throws
        -> RecipeBatchPage<RecipeListItem>
    func batches(workspaceID: String, filters: BatchListFilters, cursor: String?) async throws
        -> RecipeBatchPage<BatchListItem>
}

enum RecipeBatchListServiceError: Error {
    case unreadableResponse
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
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.recipe_list(.init(path: .init(workspace_id: workspaceID), query: requestQuery))
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode(capture)
    }

    func batches(workspaceID: String, filters: BatchListFilters, cursor: String?) async throws
        -> RecipeBatchPage<BatchListItem> {
        var query = Operations.batch_list.Input.Query()
        query.q = filters.query.isEmpty ? nil : filters.query
        query.stage = filters.stage
        query.recipe_id = filters.recipeID
        query.cursor = cursor
        let requestQuery = query
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.batch_list(.init(path: .init(workspace_id: workspaceID), query: requestQuery))
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode(capture)
    }

    private func decode<Item>(_ capture: APIResponseCapture) throws -> RecipeBatchPage<Item> {
        guard let data = capture.data else { throw RecipeBatchListServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(RecipeBatchPage<Item>.self, from: data)
    }
}
