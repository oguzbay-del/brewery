@testable import Demleme
import Foundation
import Testing

/// Answers `ingredients` only. The query `slow` waits until the test calls `release`.
private actor FakeIngredientEditor: RecipeEditorService {
    private(set) var requests: [String] = []
    private var items = [RecipeIngredientOption(id: "i1", name: "Pale Ale malt")]
    private var failure: (any Error)?
    private var held: CheckedContinuation<Void, Never>?

    var isHolding: Bool { held != nil }

    func setItems(_ value: [RecipeIngredientOption]) { items = value }

    func setFailure(_ value: any Error) { failure = value }

    func release() {
        held?.resume()
        held = nil
    }

    func ingredients(kind: String, query: String) async throws -> [RecipeIngredientOption] {
        requests.append("\(kind):\(query)")
        if query == "slow" {
            await withCheckedContinuation { held = $0 }
            return [RecipeIngredientOption(id: "old", name: "Old")]
        }
        if let failure { throw failure }
        return items
    }

    func access() async -> RecipeEditorAccess {
        RecipeEditorAccess(canEdit: false, canPublish: false)
    }

    func recipe(id _: String) async throws -> RecipeHeader {
        throw RecipeEditorServiceError.unreadableResponse
    }

    func version(id _: String) async throws -> RecipeVersionDocument {
        throw RecipeEditorServiceError.unreadableResponse
    }

    func startDraft(recipeID _: String) async throws -> RecipeVersionDocument {
        throw RecipeEditorServiceError.unreadableResponse
    }

    func save(
        versionID _: String,
        etag _: String,
        lines _: [RecipeLineSection: [RecipeLine]]
    ) async throws -> RecipeVersionDocument {
        throw RecipeEditorServiceError.unreadableResponse
    }

    func publish(versionID _: String, etag _: String, changeNote _: String?) async throws -> RecipeVersionDocument {
        throw RecipeEditorServiceError.unreadableResponse
    }

    func adjust(versionID _: String, target _: RecipeAdjustTarget, value _: Double) async throws -> RecipeAdjustment {
        throw RecipeEditorServiceError.unreadableResponse
    }

    func calculate(versionID _: String) async throws -> RecipeCalculation {
        throw RecipeEditorServiceError.unreadableResponse
    }
}

@MainActor
struct IPadE17IngredientListTests {
    @Test("A load sends the kind and the query and shows the options")
    func kindAndQuery() async {
        let editor = FakeIngredientEditor()
        let store = IPadE17IngredientListStore(editor: editor)

        await store.load(kind: "fermentable", query: "")
        await store.load(kind: "hop", query: "citra")

        let requests = await editor.requests
        #expect(requests == ["fermentable:", "hop:citra"])
        #expect(store.phase == .loaded([RecipeIngredientOption(id: "i1", name: "Pale Ale malt")]))
    }

    @Test("An empty answer gives the empty state")
    func emptyAnswer() async {
        let editor = FakeIngredientEditor()
        await editor.setItems([])
        let store = IPadE17IngredientListStore(editor: editor)

        await store.load(kind: "yeast", query: "")

        #expect(store.phase == .empty)
    }

    @Test("An error gives the failed state")
    func failedAnswer() async {
        let editor = FakeIngredientEditor()
        await editor.setFailure(RecipeEditorServiceError.noWorkspace)
        let store = IPadE17IngredientListStore(editor: editor)

        await store.load(kind: "misc", query: "")

        #expect(store.phase == .failed(.noWorkspace))
    }

    @Test("An old answer does not replace a new one")
    func oldAnswerIsDropped() async {
        let editor = FakeIngredientEditor()
        let store = IPadE17IngredientListStore(editor: editor)

        let first = Task { await store.load(kind: "hop", query: "slow") }
        while await !editor.isHolding {
            await Task.yield()
        }
        await store.load(kind: "hop", query: "new")
        await editor.release()
        await first.value

        #expect(store.phase == .loaded([RecipeIngredientOption(id: "i1", name: "Pale Ale malt")]))
    }
}
