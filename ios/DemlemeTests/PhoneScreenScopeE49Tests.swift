@testable import Demleme
import Testing

struct PhoneScreenScopeE49Tests {
    @Test func tankDetailIsReadOnlyWithDocumentedReads() {
        #expect(PhoneScreenScope.mode(for: .e49) == .readOnly)
        #expect(PhoneScreenScope.definition(for: .e49).screen == .e49)
        #expect(PhoneScreenScope.definition(for: .e49).conceptPanel == "pane-tk")
        #expect(
            PhoneScreenScope.definition(for: .e49).apiDependency ==
                .documented(["vessels_get", "vessels_history", "batch_list"])
        )
        #expect(PhoneScreenScope.hasAdapter(for: .e49))
        #expect(!PhoneScreenScope.allows(.recordPackaging, for: .e49))
        #expect(!PhoneScreenScope.allows(.acceptCalibration, for: .e49))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e49))
    }
}
