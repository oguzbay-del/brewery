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
}

private let previewLabels = RecipeBatchListLabels(
    search: "Search", favorites: "Favorites", folder: "Folder", tag: "Tag", kind: "Kind", stage: "Stage",
    loading: "Loading", empty: "No items", error: "Could not load", retry: "Retry",
    more: "Load more", selectItem: "Select an item", unknownStage: "Unknown",
    stageNames: ["planned": "Planned"]
)

#Preview("Recipes") {
    RecipeBatchListView(
        store: RecipeBatchListStore(service: PreviewRecipeBatchListService(empty: false), workspaceID: "preview"),
        labels: previewLabels,
        onSelect: { _ in }
    )
}

#Preview("Empty") {
    RecipeBatchListView(
        store: RecipeBatchListStore(service: PreviewRecipeBatchListService(empty: true), workspaceID: "preview"),
        labels: previewLabels,
        onSelect: { _ in }
    )
}
#endif
