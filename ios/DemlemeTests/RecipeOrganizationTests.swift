@testable import Demleme
import Foundation
import HTTPTypes
import Testing

struct RecipeOrganizationTests {
    private static let recipe = """
    {"id":"r-1","name":"Pale","version":5,"folder_id":"f-1","tag_ids":["t-1"],"is_favorite":true,"is_locked":false,\
    "created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z"}
    """
    private let item = RecipeOrganizationItem(id: "f-1", name: "House", version: 2)

    private func service(_ transport: QueuedTransport) -> LiveRecipeOrganizationService {
        LiveRecipeOrganizationService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
    }

    @Test("The recipe has its folder, its tags and its version")
    func readRecipe() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: Self.recipe)])
        let recipe = try await service(transport).recipe(id: "r-1")
        #expect(
            recipe == ManagedRecipe(
                id: "r-1", name: "Pale", version: 5, folderId: "f-1", tagIds: ["t-1"], isFavorite: true
            )
        )
    }

    @Test("A folder change and a deletion send the version of the recipe")
    func writeRecipe() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: Self.recipe),
            .init(status: 204, body: ""),
        ])
        let live = service(transport)
        try await live.updateRecipe(id: "r-1", version: 5, fields: ["folder_id": .null])
        try await live.deleteRecipe(id: "r-1", version: 6)

        let sent = await transport.requests.dropFirst()
        #expect(sent.map(\.method) == ["PATCH", "DELETE"])
        #expect(sent.map(\.path) == ["/v1/workspaces/ws-1/recipes/r-1", "/v1/workspaces/ws-1/recipes/r-1"])
        #expect(sent.map(\.ifMatch) == [#""5""#, #""6""#])
        #expect(sent.first?.body == #"{"folder_id":null}"#)
    }

    @Test("Favorite and tag use PUT to set and DELETE to remove")
    func marks() async throws {
        let done = QueuedTransport.Reply(status: 204, body: "")
        let transport = QueuedTransport([QueuedTransport.session(), done, done, done, done])
        let live = service(transport)
        try await live.setFavorite(true, recipeID: "r-1")
        try await live.setFavorite(false, recipeID: "r-1")
        try await live.setTag("t-1", isOn: true, recipeID: "r-1")
        try await live.setTag("t-1", isOn: false, recipeID: "r-1")

        let sent = await transport.requests.dropFirst()
        #expect(sent.map(\.method) == ["PUT", "DELETE", "PUT", "DELETE"])
        #expect(sent.first?.path == "/v1/workspaces/ws-1/recipes/r-1/favorite")
        #expect(sent.last?.path == "/v1/workspaces/ws-1/recipes/r-1/tags/t-1")
    }

    @Test("A folder gets a new name and is deleted with its version")
    func folders() async throws {
        let folder = """
        {"id":"f-1","name":"Club","version":3,"created_at":"2026-11-20T10:00:00Z",\
        "updated_at":"2026-11-20T10:00:00Z"}
        """
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(status: 201, body: folder),
            .init(body: folder),
            .init(status: 204, body: ""),
        ])
        let live = service(transport)
        try await live.create(.folder, name: "Club")
        try await live.rename(.folder, item: item, name: "Club")
        try await live.delete(.folder, item: item)

        let sent = await transport.requests.dropFirst()
        #expect(sent.map(\.method) == ["POST", "PATCH", "DELETE"])
        #expect(sent.first?.idempotencyKey != nil)
        #expect(sent.last?.ifMatch == #""2""#)
        #expect(sent.dropFirst().first?.body == #"{"name":"Club"}"#)
    }

    @Test("A folder with recipes and a used name have their own texts")
    func texts() {
        let full = TankWriteFailure(status: 409, codes: ["folder_not_empty"], isFinal: true)
        #expect(
            RecipeActionFailureText.message(full, locale: .en)
                == "The folder is not empty. Move its contents first."
        )
        let locked = TankWriteFailure(status: 409, codes: [], isFinal: true)
        #expect(
            RecipeActionFailureText.message(locked, locale: .en) == UiText.text("recipe_actions.locked", locale: .en)
        )
        #expect(RecipeOrganizationSheet.name("  Club ") == "Club")
        #expect(RecipeOrganizationSheet.name(" ") == nil)
        #expect(RecipeOrganizationSheet.name(String(repeating: "a", count: 101)) == nil)
    }
}
