import Foundation

/// One built-in recipe template in the list (E01 "start from template", T3.11).
/// The values are the source values that the server sends; the app does not calculate.
struct RecipeTemplateItem: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let summary: String?
    let complete: Bool
    let sourceOG: Double?
    let sourceIBU: Double?
}

struct RecipeTemplatePage: Equatable, Sendable {
    let items: [RecipeTemplateItem]
    let nextCursor: String?
}

/// The draft recipe that a copy made.
struct CopiedRecipe: Equatable, Sendable {
    let recipeID: String
    let draftVersionID: String?
    let name: String
}

/// `recipe_template_list` and `recipe_template_copy`.
protocol RecipeTemplateService: Sendable {
    func templates(query: String, cursor: String?) async throws -> RecipeTemplatePage
    /// Copies a template into the workspace. A retry sends the same `idempotencyKey`.
    func copy(templateID: String, idempotencyKey: String) async throws -> CopiedRecipe
}

enum RecipeTemplateServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveRecipeTemplateService: RecipeTemplateService {
    /// Page size of the template list (same as the web).
    static let pageSize: Int32 = 50

    let api: APIClient
    let workspace: WorkspaceResolver

    func templates(query: String, cursor: String?) async throws -> RecipeTemplatePage {
        let workspaceID = try await requireWorkspace()
        var parameters = Operations.recipe_template_list.Input.Query()
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        parameters.q = trimmed.isEmpty ? nil : trimmed
        parameters.limit = Self.pageSize
        parameters.sort = "name"
        parameters.cursor = cursor
        let requestQuery = parameters
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.recipe_template_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode(TemplatePageDTO.self, from: capture).value
    }

    func copy(templateID: String, idempotencyKey: String) async throws -> CopiedRecipe {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.recipe_template_copy(
                    .init(
                        path: .init(workspace_id: workspaceID, id: templateID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(.init())
                    )
                )
            }
        }
        guard case .created = output else { throw APIError.unexpected(status: 0) }
        return try decode(CopiedRecipeDTO.self, from: capture).value
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw RecipeTemplateServiceError.noWorkspace
        }
        return workspaceID
    }

    private func decode<T: Decodable>(_ type: T.Type, from capture: APIResponseCapture) throws -> T {
        guard let data = capture.data else { throw RecipeTemplateServiceError.unreadableResponse }
        do {
            let decoder = JSONDecoder()
            decoder.keyDecodingStrategy = .convertFromSnakeCase
            return try decoder.decode(type, from: data)
        } catch {
            throw RecipeTemplateServiceError.unreadableResponse
        }
    }
}

private struct TemplatePageDTO: Decodable {
    struct Item: Decodable {
        let id: String
        let name: String
        let summary: String?
        let complete: Bool
        let sourceOgSg: Double?
        let sourceIbu: Double?
    }

    let items: [Item]
    let nextCursor: String?

    var value: RecipeTemplatePage {
        RecipeTemplatePage(
            items: items.map {
                RecipeTemplateItem(
                    id: $0.id,
                    name: $0.name,
                    summary: $0.summary,
                    complete: $0.complete,
                    sourceOG: $0.sourceOgSg,
                    sourceIBU: $0.sourceIbu
                )
            },
            nextCursor: nextCursor
        )
    }
}

private struct CopiedRecipeDTO: Decodable {
    let id: String
    let name: String
    let draftVersionId: String?

    var value: CopiedRecipe {
        CopiedRecipe(recipeID: id, draftVersionID: draftVersionId, name: name)
    }
}
