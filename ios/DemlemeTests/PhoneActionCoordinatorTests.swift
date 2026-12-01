@testable import Demleme
import Testing

@MainActor
@Suite("Phone compact action adapter")
struct PhoneActionCoordinatorTests {
    @Test("A duplicate action does not run")
    func duplicateActionDoesNotRun() async {
        let coordinator = PhoneActionCoordinator()
        var calls = 0

        let first = Task {
            await coordinator.run(id: "same", errorText: { _ in "failed" }, operation: {
                calls += 1
                try? await Task.sleep(for: .milliseconds(100))
            })
        }
        await Task.yield()
        await coordinator.run(id: "same", errorText: { _ in "failed" }, operation: {
            calls += 1
        })
        await first.value

        #expect(calls == 1)
        #expect(coordinator.pendingActionID == nil)
    }

    @Test("A running action blocks every other action")
    func anotherActionDoesNotRun() async {
        let coordinator = PhoneActionCoordinator()
        var firstCalls = 0
        var secondCalls = 0

        let first = Task {
            await coordinator.run(id: "first", errorText: { _ in "failed" }, operation: {
                firstCalls += 1
                try? await Task.sleep(for: .milliseconds(100))
            })
        }
        await Task.yield()
        await coordinator.run(id: "second", errorText: { _ in "failed" }, operation: {
            secondCalls += 1
        })
        await first.value

        #expect(firstCalls == 1)
        #expect(secondCalls == 0)
    }

    @Test("A failed action keeps an explicit message")
    func failureSetsMessage() async {
        let coordinator = PhoneActionCoordinator()

        await coordinator.run(id: "fail", errorText: { _ in "Try again" }, operation: {
            throw TestFailure.failure
        })

        #expect(coordinator.pendingActionID == nil)
        #expect(coordinator.errorMessage == "Try again")
    }

    @Test("A new run clears the previous error")
    func newRunClearsError() async {
        let coordinator = PhoneActionCoordinator()
        await coordinator.run(id: "fail", errorText: { _ in "Try again" }, operation: {
            throw TestFailure.failure
        })

        await coordinator.run(id: "success", errorText: { _ in "Unused" }, operation: {})

        #expect(coordinator.errorMessage == nil)
        #expect(coordinator.pendingActionID == nil)
    }

    @Test("Only blank input is rejected by the compact adapter")
    func blankInputIsRejected() {
        #expect(!PhoneInputPolicy.hasText(""))
        #expect(!PhoneInputPolicy.hasText(" \n"))
        #expect(PhoneInputPolicy.hasText("value"))
    }
}

private enum TestFailure: Error {
    case failure
}
