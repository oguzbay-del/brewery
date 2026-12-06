@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor RecipeBatchTransport: ClientTransport {
    private(set) var paths: [String] = []

    func send(
        _ request: HTTPRequest, body _: HTTPBody?, baseURL _: URL, operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        paths.append(request.path ?? "")
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let body: String
        switch operationID {
        case "recipe_list":
            body = """
            {"items":[{"id":"00000000-0000-0000-0000-000000000001","name":"Ale",
            "is_locked":false,"tag_ids":[],"is_favorite":true,"created_at":"2026-01-01T00:00:00Z",
            "updated_at":"2026-01-01T00:00:00Z","version":1}],"next_cursor":"next"}
            """
        case "batch_list":
            body = """
            {"items":[{"id":"00000000-0000-0000-0000-000000000002","code":"B-1","name":"Ale",
            "recipe_id":"00000000-0000-0000-0000-000000000001",
            "recipe_version_id":"00000000-0000-0000-0000-000000000003",
            "recipe_version_number":1,"stage":"planned","created_at":"2026-01-01T00:00:00Z",
            "updated_at":"2026-01-01T00:00:00Z","version":1}],"next_cursor":null}
            """
        case "folder_list":
            body = """
            {"items":[{"id":"00000000-0000-0000-0000-000000000010","name":"IPAs",
            "created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","version":1}]}
            """
        case "tag_list":
            body = """
            {"items":[{"id":"00000000-0000-0000-0000-000000000020","name":"Citrus",
            "created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z","version":1}]}
            """
        default:
            body = "{}"
        }
        return (response, HTTPBody(body))
    }
}

struct RecipeBatchListAPITests {
    @Test func generatedOperationsSendWorkspaceAndFilters() async throws {
        let transport = RecipeBatchTransport()
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let service = LiveRecipeBatchListService(api: api)
        let workspace = "00000000-0000-0000-0000-000000000004"
        var filters = RecipeListFilters()
        filters.query = "pale ale"
        filters.favorite = true
        filters.folderID = "00000000-0000-0000-0000-000000000005"
        filters.tagID = "00000000-0000-0000-0000-000000000006"
        filters.kind = "all_grain"
        let recipes = try await service.recipes(workspaceID: workspace, filters: filters, cursor: "next")
        #expect(recipes.items.first?.name == "Ale")
        #expect(recipes.items.first?.isFavorite == true)
        #expect(recipes.nextCursor == "next")
        var batches = BatchListFilters()
        batches.query = "ale"
        batches.stage = "planned"
        batches.recipeID = "00000000-0000-0000-0000-000000000001"
        let page = try await service.batches(workspaceID: workspace, filters: batches, cursor: nil)
        #expect(page.items.first?.code == "B-1")
        #expect(page.nextCursor == nil)
        let paths = await transport.paths
        #expect(paths.count == 2)
        let recipeURL = try #require(URLComponents(string: paths[0]))
        #expect(recipeURL.path == "/v1/workspaces/\(workspace)/recipes")
        #expect(recipeURL.queryItems?.contains(URLQueryItem(name: "q", value: "pale ale")) == true)
        #expect(recipeURL.queryItems?.contains(URLQueryItem(name: "favorite", value: "true")) == true)
        #expect(recipeURL.queryItems?.contains(
            URLQueryItem(name: "folder_id", value: filters.folderID)
        ) == true)
        #expect(recipeURL.queryItems?.contains(
            URLQueryItem(name: "tag_id", value: filters.tagID)
        ) == true)
        #expect(recipeURL.queryItems?.contains(URLQueryItem(name: "kind", value: "all_grain")) == true)
        #expect(recipeURL.queryItems?.contains(URLQueryItem(name: "cursor", value: "next")) == true)
        let batchURL = try #require(URLComponents(string: paths[1]))
        #expect(batchURL.path == "/v1/workspaces/\(workspace)/batches")
        #expect(batchURL.queryItems?.contains(URLQueryItem(name: "q", value: "ale")) == true)
        #expect(batchURL.queryItems?.contains(URLQueryItem(name: "stage", value: "planned")) == true)
        #expect(batchURL.queryItems?.contains(
            URLQueryItem(name: "recipe_id", value: batches.recipeID)
        ) == true)
    }

    @Test func generatedOperationsOmitEmptyOptionalFilters() async throws {
        let transport = RecipeBatchTransport()
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let service = LiveRecipeBatchListService(api: api)
        let workspace = "00000000-0000-0000-0000-000000000004"
        _ = try await service.recipes(
            workspaceID: workspace, filters: RecipeListFilters(), cursor: nil
        )
        _ = try await service.batches(
            workspaceID: workspace, filters: BatchListFilters(), cursor: nil
        )
        let paths = await transport.paths
        #expect(paths.count == 2)
        for path in paths {
            let url = try #require(URLComponents(string: path))
            #expect(url.queryItems == nil)
        }
    }

    @Test func generatedFolderAndTagListDecode() async throws {
        let transport = RecipeBatchTransport()
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let service = LiveRecipeBatchListService(api: api)
        let workspace = "00000000-0000-0000-0000-000000000004"
        let folders = try await service.folders(workspaceID: workspace)
        let tags = try await service.tags(workspaceID: workspace)
        #expect(folders == [.init(id: "00000000-0000-0000-0000-000000000010", label: "IPAs")])
        #expect(tags == [.init(id: "00000000-0000-0000-0000-000000000020", label: "Citrus")])
        let paths = await transport.paths
        #expect(paths.count == 2)
        let folderURL = try #require(URLComponents(string: paths[0]))
        #expect(folderURL.path == "/v1/workspaces/\(workspace)/folders")
        let tagURL = try #require(URLComponents(string: paths[1]))
        #expect(tagURL.path == "/v1/workspaces/\(workspace)/tags")
    }
}
