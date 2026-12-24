@testable import Demleme
import Testing

struct PhoneScreenScopeE38Tests {
    @Test func styleComparisonIsReadOnlyOnThePhone() {
        #expect(PhoneScreenScope.definition(for: .e38).conceptPanel == "pane-sg")
        #expect(PhoneScreenScope.mode(for: .e38) == .readOnly)
        #expect(PhoneScreenScope.hasAdapter(for: .e38))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e38))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e38))
    }
}
