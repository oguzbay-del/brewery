@testable import Demleme
import Testing

struct PhoneE01E11RecipeBatchListTests {
    /// Issue #1278: E11 shows the recipe and batch list on iPhone in each mode.
    @Test func e11RecipeAndBatchListIsReadOnlyInEachMode() {
        #expect(PhoneE01E11Key.e11.scope(in: .home) == .readOnly)
        #expect(PhoneE01E11Key.e11.scope(in: .business) == .readOnly)
        #expect(PhoneE01E11Key.e11.apiOperations == ["recipe_list", "batch_list"])
    }

    @Test func e11RecipeAndBatchListExposesOnlySearch() {
        #expect(PhoneE01E11Key.e11.allowedActions == [.search])
    }
}
