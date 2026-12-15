@testable import Demleme
import Testing

struct PhoneScreenScopeE44Tests {
    @Test func planModeAndDefinitionMatchTheScreenMatrix() {
        #expect(PhoneScreenScope.mode(for: .e44) == .outOfScope)
        #expect(PhoneScreenScope.definition(for: .e44).conceptPanel == "pane-lb")
        #expect(
            PhoneScreenScope.definition(for: .e44).apiDependency ==
                .existingOwner("iPad and web")
        )
    }

    @Test func labelsScreenStaysOutOfIPhoneScope() {
        #expect(PhoneScreenScope.mode(for: .e44) == .outOfScope)
        #expect(PhoneScreenScope.definition(for: .e44).screen == .e44)
        #expect(!PhoneScreenScope.hasAdapter(for: .e44))

        let action = PhoneCompactAction(
            id: "labels",
            title: "Labels",
            systemImage: nil,
            capability: .editToday
        )
        let presentation = PhoneCompactPresentation(
            screen: .e44,
            title: "Labels",
            sections: [],
            actions: [action]
        )
        #expect(presentation.permittedActions.isEmpty)
    }
}
