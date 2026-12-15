@testable import Demleme
import Testing

struct PhoneScreenScopeE50Tests {
    @Test func planModeAndDefinitionMatchTheScreenMatrix() {
        #expect(PhoneScreenScope.mode(for: .e50) == .readOnly)
        #expect(PhoneScreenScope.definition(for: .e50).conceptPanel == "pane-lt")
        #expect(
            PhoneScreenScope.definition(for: .e50).apiDependency ==
                .missing("lot traceability report")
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
            screen: .e50,
            title: "Detail",
            sections: [],
            actions: [action]
        )
        #expect(presentation.permittedActions.isEmpty)
    }

    @Test func lotTraceIsReadOnlyAndKeepsItsAdapter() {
        #expect(PhoneScreenScope.mode(for: .e50) == .readOnly)
        #expect(PhoneScreenScope.hasAdapter(for: .e50))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e50))
        #expect(!PhoneScreenScope.allows(.recordPackaging, for: .e50))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e50))
    }
}
