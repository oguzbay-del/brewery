@testable import Demleme
import Testing

struct PhoneScreenScopeE47Tests {
    @Test func recipeScalingIsOutOfPhoneScope() {
        #expect(PhoneScreenScope.mode(for: .e47) == .outOfScope)
        #expect(PhoneScreenScope.definition(for: .e47).screen == .e47)
        #expect(PhoneScreenScope.definition(for: .e47).conceptPanel == "pane-sc")
        #expect(PhoneScreenScope.definition(for: .e47).apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e47))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e47))

        let presentation = PhoneCompactPresentation(
            screen: .e47,
            title: "Scaling",
            sections: [],
            actions: [
                PhoneCompactAction(
                    id: "scale",
                    title: "Scale",
                    systemImage: nil,
                    capability: .runTool
                )
            ]
        )
        #expect(presentation.permittedActions.isEmpty)
    }
}
