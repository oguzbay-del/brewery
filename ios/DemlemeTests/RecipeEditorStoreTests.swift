@testable import Demleme
import Foundation
import Testing

/// In-memory recipe editor service. It records the writes and answers with fixed versions.
private final class FakeRecipeEditorService: RecipeEditorService, @unchecked Sendable {
    var accessValue = RecipeEditorAccess(canEdit: true, canPublish: true)
    var header = RecipeHeader(
        id: "r1",
        name: "Citra Pale Ale",
        draftVersionID: "v1",
        approvedVersionID: nil,
        isLocked: false
    )
    var versions: [String: RecipeVersionDocument] = [:]
    var figures: [RecipeFigure] = [
        RecipeFigure(id: "og_sg", labelKey: "recipe_reader.original_gravity", value: 1.052, fractionDigits: 3),
    ]
    var saveError: (any Error)?
    var publishError: (any Error)?
    var savedLines: [[RecipeLineSection: [RecipeLine]]] = []
    var savedETags: [String] = []
    var publishedNotes: [String?] = []
    var calculateCount = 0

    func access() async -> RecipeEditorAccess { accessValue }

    func recipe(id _: String) async throws -> RecipeHeader { header }

    func version(id: String) async throws -> RecipeVersionDocument {
        guard let version = versions[id] else {
            throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
        }
        return version
    }

    func startDraft(recipeID _: String) async throws -> RecipeVersionDocument {
        let draft = Self.document(id: "v2", status: "draft", etag: "\"1\"", lines: [:])
        versions["v2"] = draft
        return draft
    }

    func save(
        versionID: String,
        etag: String,
        lines: [RecipeLineSection: [RecipeLine]]
    ) async throws -> RecipeVersionDocument {
        savedLines.append(lines)
        savedETags.append(etag)
        if let saveError { throw saveError }
        let saved = Self.document(id: versionID, status: "draft", etag: "\"\(savedETags.count + 1)\"", lines: lines)
        versions[versionID] = saved
        return saved
    }

    func publish(versionID: String, etag _: String, changeNote: String?) async throws -> RecipeVersionDocument {
        publishedNotes.append(changeNote)
        if let publishError { throw publishError }
        let current = versions[versionID]
        return Self.document(id: versionID, status: "approved", etag: "\"9\"", lines: current?.lines ?? [:])
    }

    func adjust(versionID _: String, target _: RecipeAdjustTarget, value _: Double) async throws -> RecipeAdjustment {
        RecipeAdjustment(
            status: "adjusted",
            reached: true,
            colorMinSRM: nil,
            colorMaxSRM: nil,
            fermentableAmounts: [],
            hopAmounts: [],
            figures: []
        )
    }

    func calculate(versionID _: String) async throws -> RecipeCalculation {
        calculateCount += 1
        return RecipeCalculation(figures: figures, fermentableShares: ["l1": 85.7])
    }

    func ingredients(kind _: String, query _: String) async throws -> [RecipeIngredientOption] {
        [RecipeIngredientOption(id: "i1", name: "Pale Ale malt")]
    }

    static func document(
        id: String,
        status: String,
        etag: String,
        lines: [RecipeLineSection: [RecipeLine]]
    ) -> RecipeVersionDocument {
        RecipeVersionDocument(
            id: id,
            recipeID: "r1",
            number: 1,
            status: status,
            kind: "all_grain",
            batchVolumeL: 20,
            efficiencyPct: 72,
            etag: etag,
            lines: lines,
            storedFigures: []
        )
    }
}

private func malt(_ amount: Double) -> RecipeLine {
    RecipeLine(
        id: "l1",
        serverID: "l1",
        name: "Pale Ale malt",
        amount: amount,
        timeMin: nil,
        ingredientID: "i1",
        raw: Data(#"{"id":"l1","name":"Pale Ale malt","amount_kg":4.5,"color_srm":3}"#.utf8)
    )
}

@MainActor
struct RecipeEditorStoreTests {
    private func loadedStore(
        _ service: FakeRecipeEditorService,
        allowsEditing: Bool = true
    ) async -> RecipeEditorStore {
        service.versions["v1"] = FakeRecipeEditorService.document(
            id: "v1",
            status: "draft",
            etag: "\"1\"",
            lines: [.fermentables: [malt(4.5)]]
        )
        let store = RecipeEditorStore(service: service, recipeID: "r1", allowsEditing: allowsEditing)
        await store.load()
        return store
    }

    @Test("Load opens the draft and shows the server figures")
    func loadDraft() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service)
        #expect(store.phase == .ready)
        #expect(store.recipeName == "Citra Pale Ale")
        #expect(store.lines(in: .fermentables).count == 1)
        #expect(store.figures.map(\.id) == ["og_sg"])
        #expect(service.calculateCount == 1)
        #expect(store.canEdit)
        #expect(!store.hasChanges)
    }

    @Test("A draft shows the shares of the server until an amount changes")
    func sharesOfADraft() async {
        let store = await loadedStore(FakeRecipeEditorService())
        #expect(store.share(of: malt(4.5), in: .fermentables) == 85.7)
        #expect(store.share(of: malt(4.5), in: .hops) == nil)
        store.update(malt(5), in: .fermentables)
        #expect(store.share(of: malt(5), in: .fermentables) == nil)
        await store.save()
        #expect(store.share(of: malt(5), in: .fermentables) == 85.7)
    }

    @Test("A second appearance keeps the unsaved changes")
    func loadIfNeededKeepsChanges() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service)
        store.update(malt(6), in: .fermentables)
        await store.loadIfNeeded()
        #expect(store.lines(in: .fermentables).first?.amount == 6)
        #expect(store.hasChanges)
    }

    @Test("Load keeps the draft and the approved version ids")
    func keepsVersionIDs() async {
        let service = FakeRecipeEditorService()
        service.header = RecipeHeader(
            id: "r1", name: "Pale", draftVersionID: "v1", approvedVersionID: "v0", isLocked: false
        )
        let store = await loadedStore(service)
        #expect(store.draftVersionID == "v1")
        #expect(store.approvedVersionID == "v0")
        await store.publish(changeNote: nil)
        #expect(store.draftVersionID == nil)
        #expect(store.approvedVersionID == "v1")
        await store.startDraft()
        #expect(store.draftVersionID == "v2")
    }

    @Test("A recipe without versions shows the empty state")
    func emptyRecipe() async {
        let service = FakeRecipeEditorService()
        service.header = RecipeHeader(
            id: "r1", name: "New", draftVersionID: nil, approvedVersionID: nil, isLocked: false
        )
        let store = RecipeEditorStore(service: service, recipeID: "r1", allowsEditing: true)
        await store.load()
        #expect(store.phase == .empty)
    }

    @Test("Add, change and remove lines, then save sends them with If-Match")
    func editAndSave() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service)
        store.add(RecipeLine.new(name: "Citra", ingredientID: "h1", amount: 0.02, timeMin: 60), to: .hops)
        store.update(malt(5), in: .fermentables)
        #expect(store.hasChanges)
        #expect(!store.canPublish)
        await store.save()
        #expect(service.savedETags == ["\"1\""])
        #expect(service.savedLines.first?[.hops]?.first?.ingredientID == "h1")
        #expect(service.savedLines.first?[.fermentables]?.first?.amount == 5)
        #expect(store.writeState == .saved)
        #expect(!store.hasChanges)
        #expect(store.document?.etag == "\"2\"")
        #expect(service.calculateCount == 2)

        store.remove(lineID: "l1", from: .fermentables)
        #expect(store.lines(in: .fermentables).isEmpty)
        store.discardChanges()
        #expect(store.lines(in: .fermentables).count == 1)
    }

    @Test("A 412 keeps the local lines and offers the conflict choice")
    func conflict() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service)
        service.saveError = APIError.problem(code: "precondition_failed", status: 412, requestId: nil, title: nil)
        store.update(malt(6), in: .fermentables)
        await store.save()
        #expect(store.writeState == .conflict)
        #expect(store.lines(in: .fermentables).first?.amount == 6)

        service.saveError = nil
        await store.reapplyChanges()
        #expect(store.writeState == .saved)
        #expect(service.savedLines.last?[.fermentables]?.first?.amount == 6)
    }

    @Test("Use the server version drops the local lines")
    func useServerVersion() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service)
        service.saveError = APIError.problem(code: "precondition_failed", status: 412, requestId: nil, title: nil)
        store.update(malt(7), in: .fermentables)
        await store.save()
        await store.useServerVersion()
        #expect(store.writeState == .idle)
        #expect(store.lines(in: .fermentables).first?.amount == 4.5)
    }

    @Test("Publish sends the trimmed note and makes the version read only")
    func publish() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service)
        #expect(store.canPublish)
        await store.publish(changeNote: "  First release  ")
        #expect(service.publishedNotes == ["First release"])
        #expect(store.writeState == .published)
        #expect(store.document?.status == "approved")
        #expect(!store.canEdit)
        #expect(!store.canPublish)
        #expect(store.canStartDraft)
    }

    @Test("An empty note publishes without a note")
    func publishWithoutNote() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service)
        await store.publish(changeNote: "   ")
        #expect(service.publishedNotes == [nil])
    }

    @Test("Without the publish permission the action does not show")
    func noPublishPermission() async {
        let service = FakeRecipeEditorService()
        service.accessValue = RecipeEditorAccess(canEdit: true, canPublish: false)
        let store = await loadedStore(service)
        #expect(!store.canPublish)
        await store.publish(changeNote: nil)
        #expect(service.publishedNotes.isEmpty)
    }

    @Test("A 403 on publish shows the failed state with the code")
    func publishForbidden() async {
        let service = FakeRecipeEditorService()
        service.publishError = APIError.problem(code: "forbidden", status: 403, requestId: nil, title: nil)
        let store = await loadedStore(service)
        await store.publish(changeNote: nil)
        #expect(store.writeState == .failed(code: "forbidden"))
    }

    @Test("The iPhone reader never edits")
    func readerIsReadOnly() async {
        let service = FakeRecipeEditorService()
        let store = await loadedStore(service, allowsEditing: false)
        #expect(!store.canEdit)
        #expect(!store.canPublish)
        store.add(RecipeLine.new(name: "Citra", ingredientID: "h1", amount: 0.02, timeMin: 60), to: .hops)
        #expect(store.lines(in: .hops).isEmpty)
    }

    @Test("A locked recipe cannot be edited")
    func lockedRecipe() async {
        let service = FakeRecipeEditorService()
        service.header = RecipeHeader(
            id: "r1", name: "Locked", draftVersionID: "v1", approvedVersionID: nil, isLocked: true
        )
        let store = await loadedStore(service)
        #expect(!store.canEdit)
    }

    @Test("A published version starts a new draft")
    func startDraft() async {
        let service = FakeRecipeEditorService()
        service.header = RecipeHeader(
            id: "r1", name: "Old", draftVersionID: nil, approvedVersionID: "v0", isLocked: false
        )
        service.versions["v0"] = FakeRecipeEditorService.document(
            id: "v0", status: "approved", etag: "\"3\"", lines: [:]
        )
        let store = RecipeEditorStore(service: service, recipeID: "r1", allowsEditing: true)
        await store.load()
        #expect(store.canStartDraft)
        await store.startDraft()
        #expect(store.document?.id == "v2")
        #expect(store.canEdit)
    }
}

struct RecipeEditorAccessTests {
    @Test("Home mode publishes with recipe.edit")
    func homeMode() {
        let context = WorkspaceContext(id: "w", permissions: ["recipe.edit"], mode: "home")
        #expect(RecipeEditorAccess.from(context) == RecipeEditorAccess(canEdit: true, canPublish: true))
    }

    @Test("Business mode needs recipe.approve to publish")
    func businessMode() {
        let editor = WorkspaceContext(id: "w", permissions: ["recipe.edit"], mode: "business")
        #expect(RecipeEditorAccess.from(editor) == RecipeEditorAccess(canEdit: true, canPublish: false))
        let approver = WorkspaceContext(id: "w", permissions: ["recipe.approve"], mode: "business")
        #expect(RecipeEditorAccess.from(approver) == RecipeEditorAccess(canEdit: false, canPublish: true))
    }

    @Test("No workspace gives no access")
    func noWorkspace() {
        #expect(RecipeEditorAccess.from(nil) == .none)
    }
}
