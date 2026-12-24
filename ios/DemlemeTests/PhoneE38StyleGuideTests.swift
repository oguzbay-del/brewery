@testable import Demleme
import Testing

struct PhoneE38StyleGuideTests {
    @Test @MainActor func namesEachSideFromTheCatalog() {
        let left = PhoneE38StyleGuideView.sideTitleKey(.left)
        let right = PhoneE38StyleGuideView.sideTitleKey(.right)
        #expect(left != right)
        for key in [left, right] {
            #expect(UiText.text(key, locale: .tr) != key)
            #expect(UiText.text(key, locale: .en) != key)
        }
    }
}
