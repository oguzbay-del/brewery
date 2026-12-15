@testable import Demleme
import Testing

struct PhoneScreenScopeE45Tests {
    @Test func planModeIsOutOfScope() {
        #expect(PhoneScreenScope.mode(for: .e45) == .outOfScope)
    }

    @Test func definitionMatchesTheScreenMatrix() {
        #expect(PhoneScreenScope.definition(for: .e45).conceptPanel == "pane-tt")
    }

    @Test func outOfScopeKeyHasNoIPhoneApiDependency() {
        #expect(PhoneScreenKey.e45.rawValue == "E45")
        #expect(PhoneScreenScope.definition(for: .e45).screen == .e45)
        #expect(PhoneScreenScope.definition(for: .e45).apiDependency == .documented([]))
    }

    @Test func e45StaysOutOfIPhoneScope() {
        #expect(PhoneScreenScope.mode(for: .e45) == .outOfScope)
        #expect(!PhoneScreenScope.hasAdapter(for: .e45))
    }

    @Test func outOfScopeScreenPermitsNoAction() {
        let action = PhoneCompactAction(
            id: "run",
            title: "Run",
            systemImage: nil,
            capability: .runTool
        )
        let presentation = PhoneCompactPresentation(
            screen: .e45,
            title: "Tank tour",
            sections: [],
            actions: [action]
        )

        #expect(!PhoneScreenScope.allows(.runTool, for: .e45))
        #expect(presentation.permittedActions.isEmpty)
    }
}
