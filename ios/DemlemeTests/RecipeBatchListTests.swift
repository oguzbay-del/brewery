@testable import Demleme
import Foundation
import Testing

private actor FakeRecipeBatchListService: RecipeBatchListService {
    var recipePages: [String: RecipeBatchPage<RecipeListItem>] = [:]
    var batchPages: [String: RecipeBatchPage<BatchListItem>] = [:]
    var batchPage = RecipeBatchPage<BatchListItem>(items: [], nextCursor: nil)
    var foldersResult: [RecipeBatchFilterOption] = []
    var tagsResult: [RecipeBatchFilterOption] = []
    var fail = false
    var failFolders = false
    var failTags = false
    var delay: Duration?
    private(set) var workspaces: [String] = []
    private(set) var recipeFilters: [RecipeListFilters] = []
    private(set) var batchFilters: [BatchListFilters] = []
    private(set) var cursors: [String?] = []
    private(set) var filterWorkspaces: [String] = []

    func configure(
        pages: [String: RecipeBatchPage<RecipeListItem>] = [:],
        batchPages: [String: RecipeBatchPage<BatchListItem>] = [:],
        batch: RecipeBatchPage<BatchListItem> = .init(items: [], nextCursor: nil),
        folders: [RecipeBatchFilterOption] = [],
        tags: [RecipeBatchFilterOption] = [],
        fail: Bool = false,
        delay: Duration? = nil
    ) {
        recipePages = pages
        self.batchPages = batchPages
        batchPage = batch
        foldersResult = folders
        tagsResult = tags
        self.fail = fail
        self.delay = delay
    }

    func setFilterFailures(folders: Bool, tags: Bool) {
        failFolders = folders
        failTags = tags
    }

    func recipes(workspaceID: String, filters: RecipeListFilters, cursor: String?) async throws
        -> RecipeBatchPage<RecipeListItem> {
        workspaces.append(workspaceID)
        recipeFilters.append(filters)
        cursors.append(cursor)
        if let delay { try await Task.sleep(for: delay) }
        if fail { throw APIError.unexpected(status: 500) }
        return recipePages[cursor ?? "first"] ?? .init(items: [], nextCursor: nil)
    }

    func batches(workspaceID: String, filters: BatchListFilters, cursor: String?) async throws
        -> RecipeBatchPage<BatchListItem> {
        workspaces.append(workspaceID)
        batchFilters.append(filters)
        cursors.append(cursor)
        if fail { throw APIError.unexpected(status: 500) }
        return batchPages[cursor ?? "first"] ?? batchPage
    }

    func folders(workspaceID: String) async throws -> [RecipeBatchFilterOption] {
        filterWorkspaces.append(workspaceID)
        if fail || failFolders { throw APIError.unexpected(status: 500) }
        return foldersResult
    }

    func tags(workspaceID: String) async throws -> [RecipeBatchFilterOption] {
        filterWorkspaces.append(workspaceID)
        if fail || failTags { throw APIError.unexpected(status: 500) }
        return tagsResult
    }
}

@MainActor
struct RecipeBatchListTests {
    private let recipe = RecipeListItem(id: "r1", name: "Ale", isFavorite: true)

    @Test func loadsAndPaginatesWithWorkspaceAndFilters() async {
        let service = FakeRecipeBatchListService()
        let second = RecipeListItem(id: "r2", name: "Lager", isFavorite: false)
        await service.configure(pages: [
            "first": .init(items: [recipe], nextCursor: "next"),
            "next": .init(items: [recipe, second], nextCursor: nil),
        ])
        let store = RecipeBatchListStore(service: service, workspaceID: "workspace-1")
        var request = RecipeBatchListRequest()
        request.recipes.query = "ale"
        request.recipes.favorite = true
        request.recipes.folderID = "folder"
        await store.load(request)
        #expect(store.phase == .ready)
        #expect(store.rows == [.recipe(recipe)])
        await store.loadNext(for: request)
        #expect(store.rows == [.recipe(recipe), .recipe(second)])
        #expect(store.nextCursor == nil)
        #expect(await service.workspaces == ["workspace-1", "workspace-1"])
        #expect(await service.recipeFilters == [request.recipes, request.recipes])
        #expect(await service.cursors == [nil, "next"])
    }

    @Test func emptyErrorAndBatchStates() async {
        let service = FakeRecipeBatchListService()
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        var request = RecipeBatchListRequest()
        await store.load(request)
        #expect(store.phase == .empty)
        await service.configure(fail: true)
        await store.load(request)
        #expect(store.phase == .failed)
        let batch = BatchListItem(id: "b", name: "Ale", code: "B-1", recipeId: "r", stage: "planned")
        await service.configure(batch: .init(items: [batch], nextCursor: nil))
        request.kind = .batches
        request.batches.query = "ale"
        request.batches.stage = "planned"
        await store.load(request)
        #expect(store.rows == [.batch(batch)])
        #expect(store.phase == .ready)
        #expect(await service.batchFilters == [request.batches])
        #expect(await service.cursors == [nil, nil, nil])
    }

    @Test func pageFailureKeepsRowsAndCanRetry() async {
        let service = FakeRecipeBatchListService()
        let first = RecipeBatchPage(items: [recipe], nextCursor: "next")
        await service.configure(pages: ["first": first])
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        let request = RecipeBatchListRequest()
        await store.load(request)
        await service.configure(fail: true)
        await store.loadNext(for: request)
        #expect(store.rows == [.recipe(recipe)])
        #expect(store.pageFailed)
        await service.configure(pages: ["next": .init(items: [], nextCursor: nil)])
        await store.loadNext(for: request)
        #expect(!store.pageFailed)
        #expect(store.nextCursor == nil)
    }

    @Test func batchPaginationKeepsEachLoadedPage() async {
        let first = BatchListItem(
            id: "b1", name: "Ale", code: "B-1", recipeId: "r1", stage: "planned"
        )
        let second = BatchListItem(
            id: "b2", name: "Lager", code: "B-2", recipeId: "r2", stage: "brewing"
        )
        let service = FakeRecipeBatchListService()
        await service.configure(batchPages: [
            "first": .init(items: [first], nextCursor: "next"),
            "next": .init(items: [second], nextCursor: nil),
        ])
        let store = RecipeBatchListStore(service: service, workspaceID: "workspace")
        var request = RecipeBatchListRequest()
        request.kind = .batches
        request.batches.stage = "brewing"
        await store.load(request)
        await store.loadNext(for: request)
        #expect(store.rows == [.batch(first), .batch(second)])
        #expect(store.nextCursor == nil)
        #expect(await service.batchFilters == [request.batches, request.batches])
        #expect(await service.cursors == [nil, "next"])
    }

    @Test func repeatedCursorDoesNotLoop() async {
        let service = FakeRecipeBatchListService()
        await service.configure(pages: [
            "first": .init(items: [recipe], nextCursor: "next"),
            "next": .init(items: [], nextCursor: "next"),
        ])
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        let request = RecipeBatchListRequest()
        await store.load(request)
        await store.loadNext(for: request)
        #expect(store.pageFailed)
        #expect(store.rows == [.recipe(recipe)])
    }

    @Test func cancellationDoesNotShowAnError() async {
        let service = FakeRecipeBatchListService()
        await service.configure(delay: .seconds(10))
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        let task = Task { await store.load(RecipeBatchListRequest()) }
        await Task.yield()
        task.cancel()
        await task.value
        #expect(store.phase == .idle)
    }

    @Test func cancelledPaginationKeepsLoadedRows() async {
        let service = FakeRecipeBatchListService()
        await service.configure(
            pages: ["first": .init(items: [recipe], nextCursor: "next")]
        )
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        let request = RecipeBatchListRequest()
        await store.load(request)
        await service.configure(delay: .seconds(10))
        let task = Task { await store.loadNext(for: request) }
        await Task.yield()
        task.cancel()
        await task.value
        #expect(store.phase == .ready)
        #expect(store.rows == [.recipe(recipe)])
        #expect(!store.loadingMore)
        #expect(!store.pageFailed)
    }

    @Test func alreadyCancelledLoadDoesNotReplaceCurrentResults() async {
        let service = FakeRecipeBatchListService()
        await service.configure(pages: ["first": .init(items: [recipe], nextCursor: nil)])
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        let request = RecipeBatchListRequest()
        await store.load(request)
        let task = Task {
            withUnsafeCurrentTask { $0?.cancel() }
            await store.load(request)
        }
        await task.value
        #expect(store.phase == .ready)
        #expect(store.rows == [.recipe(recipe)])
        #expect(await service.workspaces.count == 1)
    }

    @Test func supersededLoadCannotReplaceNewerResults() async {
        let service = FakeRecipeBatchListService()
        await service.configure(delay: .seconds(10))
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        var oldRequest = RecipeBatchListRequest()
        oldRequest.recipes.query = "old"
        let oldTask = Task { await store.load(oldRequest) }
        await Task.yield()
        await service.configure(
            pages: ["first": .init(items: [recipe], nextCursor: nil)],
            delay: nil
        )
        var currentRequest = RecipeBatchListRequest()
        currentRequest.recipes.query = "current"
        await store.load(currentRequest)
        oldTask.cancel()
        await oldTask.value
        #expect(store.phase == .ready)
        #expect(store.rows == [.recipe(recipe)])
    }

    @Test func loadsFolderAndTagFilterOptions() async {
        let service = FakeRecipeBatchListService()
        let folder = RecipeBatchFilterOption(id: "f1", label: "IPAs")
        let tag = RecipeBatchFilterOption(id: "t1", label: "Citrus")
        await service.configure(folders: [folder], tags: [tag])
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        await store.loadFilters()
        #expect(store.folders == [folder])
        #expect(store.tags == [tag])
        #expect(await service.filterWorkspaces == ["w", "w"])
    }

    @Test func filterLoadRunsOncePerStore() async {
        let service = FakeRecipeBatchListService()
        let folder = RecipeBatchFilterOption(id: "f1", label: "IPAs")
        await service.configure(folders: [folder])
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        await store.loadFilters()
        await store.loadFilters()
        #expect(await service.filterWorkspaces == ["w", "w"])
    }

    @Test func filterLoadFailureKeepsOptionsEmpty() async {
        let service = FakeRecipeBatchListService()
        await service.configure(fail: true)
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        await store.loadFilters()
        #expect(store.folders.isEmpty)
        #expect(store.tags.isEmpty)
    }

    @Test func folderAndTagFilterStateReachTheService() async {
        let service = FakeRecipeBatchListService()
        await service.configure(pages: ["first": .init(items: [recipe], nextCursor: nil)])
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        var request = RecipeBatchListRequest()
        request.recipes.folderID = "folder-1"
        request.recipes.tagID = "tag-1"
        await store.load(request)
        let filters = await service.recipeFilters
        #expect(filters.first?.folderID == "folder-1")
        #expect(filters.first?.tagID == "tag-1")
    }

    @Test func folderSuccessTagFailureKeepsFolders() async {
        let service = FakeRecipeBatchListService()
        let folder = RecipeBatchFilterOption(id: "f1", label: "IPAs")
        await service.configure(folders: [folder], tags: [RecipeBatchFilterOption(id: "t1", label: "Citrus")])
        await service.setFilterFailures(folders: false, tags: true)
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        await store.loadFilters()
        #expect(store.folders == [folder])
        #expect(store.tags.isEmpty)
        #expect(store.filtersFailed)
    }

    @Test func tagSuccessFolderFailureKeepsTags() async {
        let service = FakeRecipeBatchListService()
        let tag = RecipeBatchFilterOption(id: "t1", label: "Citrus")
        await service.configure(folders: [RecipeBatchFilterOption(id: "f1", label: "IPAs")], tags: [tag])
        await service.setFilterFailures(folders: true, tags: false)
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        await store.loadFilters()
        #expect(store.folders.isEmpty)
        #expect(store.tags == [tag])
        #expect(store.filtersFailed)
    }

    @Test func retryLoadsFailedPartAndKeepsSelections() async {
        let service = FakeRecipeBatchListService()
        let folder = RecipeBatchFilterOption(id: "f1", label: "IPAs")
        let tag = RecipeBatchFilterOption(id: "t1", label: "Citrus")
        await service.configure(
            pages: ["first": .init(items: [recipe], nextCursor: nil)], folders: [folder], tags: [tag]
        )
        await service.setFilterFailures(folders: false, tags: true)
        let store = RecipeBatchListStore(service: service, workspaceID: "w")
        var request = RecipeBatchListRequest()
        request.recipes.folderID = "f1"
        await store.load(request)
        await store.loadFilters()
        #expect(store.filtersFailed)
        await service.setFilterFailures(folders: false, tags: false)
        await store.retryFilters()
        #expect(!store.filtersFailed)
        #expect(store.folders == [folder])
        #expect(store.tags == [tag])
        #expect(store.rows == [.recipe(recipe)])
        #expect(await service.recipeFilters.last?.folderID == "f1")
    }
}
