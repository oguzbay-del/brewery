#if DEBUG
import SwiftUI

private struct PreviewRecipeBatchListService: RecipeBatchListService {
    let empty: Bool

    func recipes(workspaceID: String, filters: RecipeListFilters, cursor: String?) async throws
        -> RecipeBatchPage<RecipeListItem> {
        .init(items: empty ? [] : [.init(id: "1", name: "Citra Pale Ale", isFavorite: true)], nextCursor: nil)
    }

    func batches(workspaceID: String, filters: BatchListFilters, cursor: String?) async throws
        -> RecipeBatchPage<BatchListItem> {
        .init(
            items: empty ? [] : [
                .init(id: "1", name: "Citra Pale Ale", code: "B-0001", recipeId: "1", stage: "planned")
            ],
            nextCursor: nil
        )
    }

    func folders(workspaceID: String) async throws -> [RecipeBatchFilterOption] {
        empty ? [] : [
            .init(id: "folder-1", label: "IPAs"),
            .init(id: "folder-2", label: "Stouts"),
        ]
    }

    func tags(workspaceID: String) async throws -> [RecipeBatchFilterOption] {
        empty ? [] : [
            .init(id: "tag-1", label: "Citrus"),
            .init(id: "tag-2", label: "Roast"),
        ]
    }
}

private let previewLabels = RecipeBatchListLabels(
    search: "Search", favorites: "Favorites", folder: "Folder", tag: "Tag", kind: "Kind", stage: "Stage",
    loading: "Loading", empty: "No items", error: "Could not load", retry: "Retry",
    more: "Load more", selectItem: "Select an item", unknownStage: "Unknown",
    stageNames: ["planned": "Planned"]
)

/// The store is main-actor isolated, so this helper is too. A #Preview body is
/// already main-actor isolated, so the previews call this helper directly.
@MainActor
private func previewStore(empty: Bool = false) -> RecipeBatchListStore {
    RecipeBatchListStore(service: PreviewRecipeBatchListService(empty: empty), workspaceID: "preview")
}

#Preview("Recipes") {
    RecipeBatchListView(
        store: previewStore(),
        labels: previewLabels,
        onSelect: { _ in }
    )
}

#Preview("Empty") {
    RecipeBatchListView(
        store: previewStore(empty: true),
        labels: previewLabels,
        onSelect: { _ in }
    )
}

// MARK: - iPad previews

// iPad 11-inch portrait: 834 x 1194 points.
#Preview("iPad 11-inch portrait") {
    RecipeBatchListView(
        store: previewStore(),
        labels: previewLabels,
        onSelect: { _ in }
    )
    .frame(width: 834, height: 1194)
}

// iPad 11-inch landscape: 1194 x 834 points.
#Preview("iPad 11-inch landscape") {
    RecipeBatchListView(
        store: previewStore(),
        labels: previewLabels,
        onSelect: { _ in }
    )
    .frame(width: 1194, height: 834)
}

// iPad 13-inch portrait: 1024 x 1366 points.
#Preview("iPad 13-inch portrait") {
    RecipeBatchListView(
        store: previewStore(),
        labels: previewLabels,
        onSelect: { _ in }
    )
    .frame(width: 1024, height: 1366)
}

// iPad 13-inch landscape: 1366 x 1024 points.
#Preview("iPad 13-inch landscape") {
    RecipeBatchListView(
        store: previewStore(),
        labels: previewLabels,
        onSelect: { _ in }
    )
    .frame(width: 1366, height: 1024)
}
#endif
