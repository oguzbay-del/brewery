@testable import Demleme
import Testing

struct PhoneScreenScopeE51Tests {
    @Test func planModeAndDefinitionMatchTheScreenMatrix() {
        #expect(PhoneScreenScope.mode(for: .e51) == .readOnly)
        #expect(PhoneScreenScope.definition(for: .e51).conceptPanel == "pane-hw")
        #expect(
            PhoneScreenScope.definition(for: .e51).apiDependency ==
                .documented(["recipe_version_calculation_explain"])
        )
    }

    @Test func readOnlyScreenOffersNoWriteActions() {
        let action = PhoneCompactAction(
            id: "run",
            title: "Run",
            systemImage: nil,
            capability: .runTool
        )
        let presentation = PhoneCompactPresentation(
            screen: .e51,
            title: "Detail",
            sections: [],
            actions: [action]
        )
        #expect(presentation.permittedActions.isEmpty)
    }

    @Test func calculationExplainIsReadOnlyAndHasAdapter() {
        #expect(PhoneScreenScope.mode(for: .e51) == .readOnly)
        #expect(PhoneScreenScope.hasAdapter(for: .e51))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e51))
        #expect(!PhoneScreenScope.allows(.completeTodayTask, for: .e51))
        #expect(!PhoneScreenScope.allows(.addTastingNote, for: .e51))
    }
}
