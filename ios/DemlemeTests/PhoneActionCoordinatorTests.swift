@testable import Demleme
import Testing

@MainActor
@Suite("Phone compact action adapter")
struct PhoneActionCoordinatorTests {
    @Test("A duplicate action does not run")
    func duplicateActionDoesNotRun() async {
        let coordinator = PhoneActionCoordinator()
        let gate = ActionGate()

        let first = Task {
            await coordinator.run(id: "same", errorText: { _ in "failed" }, operation: {
                await gate.wait()
            })
        }
        await gate.started()
        await coordinator.run(id: "same", errorText: { _ in "failed" }, operation: {
            gate.calls += 1
        })
        gate.release()
        await first.value

        #expect(gate.calls == 1)
        #expect(coordinator.pendingActionID == nil)
    }

    @Test("A running action blocks every other action")
    func anotherActionDoesNotRun() async {
        let coordinator = PhoneActionCoordinator()
        let gate = ActionGate()
        let second = ActionGate()

        let first = Task {
            await coordinator.run(id: "first", errorText: { _ in "failed" }, operation: {
                await gate.wait()
            })
        }
        await gate.started()
        await coordinator.run(id: "second", errorText: { _ in "failed" }, operation: {
            second.calls += 1
        })
        gate.release()
        await first.value

        #expect(gate.calls == 1)
        #expect(second.calls == 0)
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

    @Test("Only the batch summary allows calibration acceptance")
    func calibrationAcceptanceIsBatchSummaryOnly() {
        #expect(PhoneScreenScope.allows(.acceptCalibration, for: .e15))

        for screen in PhoneScreenKey.allCases where screen != .e15 {
            #expect(!PhoneScreenScope.allows(.acceptCalibration, for: screen))
        }
    }

    @Test("Calibration acceptance runs only after the user confirms")
    func calibrationAcceptanceRequiresConfirmation() async {
        let coordinator = PhoneActionCoordinator()
        let gate = ActionGate()
        let suggestion = PhoneCalibrationSuggestion(
            id: "calibration-1",
            summary: "Apply the suggestion from the last 3 batches.",
            canSuggest: true
        )

        coordinator.requestCalibrationAcceptance(
            for: .e15,
            suggestion: suggestion,
            title: "Accept calibration",
            errorText: { _ in "Try again" },
            calibrate: { gate.calls += 1 }
        )

        #expect(coordinator.pendingConfirmation != nil)
        #expect(gate.calls == 0)

        await coordinator.confirm()

        #expect(coordinator.pendingConfirmation == nil)
        #expect(coordinator.errorMessage == nil)
        #expect(gate.calls == 1)
    }

    @Test("A suggestion that the server does not allow does not show a confirmation")
    func refusedSuggestionIsIgnored() {
        let coordinator = PhoneActionCoordinator()
        let gate = ActionGate()
        let suggestion = PhoneCalibrationSuggestion(
            id: "calibration-1",
            summary: "Too few batches.",
            canSuggest: false
        )

        coordinator.requestCalibrationAcceptance(
            for: .e15,
            suggestion: suggestion,
            title: "Accept calibration",
            errorText: { _ in "Try again" },
            calibrate: { gate.calls += 1 }
        )

        #expect(coordinator.pendingConfirmation == nil)
        #expect(gate.calls == 0)
    }
}

@MainActor
private final class ActionGate {
    var calls = 0
    private var startContinuation: CheckedContinuation<Void, Never>?
    private var releaseContinuation: CheckedContinuation<Void, Never>?

    func wait() async {
        calls += 1
        startContinuation?.resume()
        startContinuation = nil
        await withCheckedContinuation { releaseContinuation = $0 }
    }

    func started() async {
        if calls > 0 { return }
        await withCheckedContinuation { startContinuation = $0 }
    }

    func release() {
        releaseContinuation?.resume()
        releaseContinuation = nil
    }
}

private enum TestFailure: Error {
    case failure
}
