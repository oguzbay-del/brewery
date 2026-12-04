import Foundation
import Observation

enum RecipeBatchListKind: Hashable, Sendable {
    case recipes, batches
}

enum RecipeBatchListRow: Equatable, Identifiable, Sendable {
    case recipe(RecipeListItem)
    case batch(BatchListItem)

    var id: String {
        switch self {
        case .recipe(let item): "recipe:\(item.id)"
        case .batch(let item): "batch:\(item.id)"
        }
    }
}

struct RecipeBatchListRequest: Equatable, Sendable {
    var kind: RecipeBatchListKind = .recipes
    var recipes = RecipeListFilters()
    var batches = BatchListFilters()
}

@MainActor
@Observable
final class RecipeBatchListStore {
    enum Phase: Equatable {
        case idle, loading, ready, empty, failed
    }

    private let service: any RecipeBatchListService
    private let workspaceID: String
    private var generation = 0
    private var request: RecipeBatchListRequest?
    private var usedCursors: Set<String> = []
    private(set) var phase: Phase = .idle
    private(set) var rows: [RecipeBatchListRow] = []
    private(set) var nextCursor: String?
    private(set) var loadingMore = false
    private(set) var pageFailed = false

    init(service: any RecipeBatchListService, workspaceID: String) {
        self.service = service
        self.workspaceID = workspaceID
    }

    func load(_ request: RecipeBatchListRequest) async {
        guard !Task.isCancelled else { return }
        generation += 1
        let current = generation
        self.request = request
        rows = []
        nextCursor = nil
        usedCursors = []
        loadingMore = false
        pageFailed = false
        phase = .loading
        do {
            let page = try await fetch(request, cursor: nil)
            try Task.checkCancellation()
            guard generation == current else { return }
            rows = page.rows
            nextCursor = page.cursor
            phase = rows.isEmpty && nextCursor == nil ? .empty : .ready
        } catch {
            guard generation == current else { return }
            phase = Task.isCancelled || error is CancellationError ? .idle : .failed
        }
    }

    func loadNext(for expectedRequest: RecipeBatchListRequest) async {
        guard !Task.isCancelled, !loadingMore, let request, request == expectedRequest,
              let cursor = nextCursor, phase == .ready else { return }
        let current = generation
        loadingMore = true
        pageFailed = false
        do {
            let page = try await fetch(request, cursor: cursor)
            try Task.checkCancellation()
            guard generation == current else { return }
            guard page.cursor.map({ $0 != cursor && !usedCursors.contains($0) }) ?? true else {
                loadingMore = false
                pageFailed = true
                return
            }
            usedCursors.insert(cursor)
            var existing = Set(rows.map(\.id))
            rows.append(contentsOf: page.rows.filter { existing.insert($0.id).inserted })
            nextCursor = page.cursor
            phase = rows.isEmpty && nextCursor == nil ? .empty : .ready
            loadingMore = false
        } catch {
            guard generation == current else { return }
            loadingMore = false
            pageFailed = !(Task.isCancelled || error is CancellationError)
        }
    }

    private func fetch(_ request: RecipeBatchListRequest, cursor: String?) async throws
        -> (rows: [RecipeBatchListRow], cursor: String?) {
        switch request.kind {
        case .recipes:
            let page = try await service.recipes(workspaceID: workspaceID, filters: request.recipes, cursor: cursor)
            return (page.items.map { .recipe($0) }, page.nextCursor)
        case .batches:
            let page = try await service.batches(workspaceID: workspaceID, filters: request.batches, cursor: cursor)
            return (page.items.map { .batch($0) }, page.nextCursor)
        }
    }
}
