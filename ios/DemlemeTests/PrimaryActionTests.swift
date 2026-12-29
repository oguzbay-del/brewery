import Testing

@testable import Demleme

/// One main action on a screen (#2183).
struct PrimaryActionTests {
    private func action(_ id: String) -> PhoneCompactAction {
        PhoneCompactAction(id: id, title: id, systemImage: nil, capability: .completeTodayTask)
    }

    @Test("Only the first task of Today is the main action")
    @MainActor
    func todayHasOneMainAction() {
        let actions = [action("a"), action("b"), action("c")]
        let main = PhoneE19CompactView.mainActionID(in: actions)
        #expect(actions.filter { $0.id == main }.map(\.id) == ["a"])
    }

    @Test("Today without a task has no main action")
    @MainActor
    func todayWithoutTasks() {
        #expect(PhoneE19CompactView.mainActionID(in: []) == nil)
    }
}
