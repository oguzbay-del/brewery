@testable import Demleme
import Testing

struct IPadE06FermentationTests {
    @Test func fermentationSectionTitleDiffersFromBatchTitle() {
        #expect(!IPadText.section(.fermentation).isEmpty)
        #expect(IPadText.section(.fermentation) != IPadText.section(.batches))
    }
}
