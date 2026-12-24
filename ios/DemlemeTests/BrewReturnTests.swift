@testable import Demleme
import Foundation
import Testing

private struct FixedSource: BrewReturnSource {
    let result: Result<RunningBrewDay?, URLError>

    func runningBrewDay(now _: Date) async throws -> RunningBrewDay? {
        try result.get()
    }
}

private func step(_ id: String, _ position: Int, _ status: String, start: Date? = nil) -> BrewDayStep {
    var step = BrewDayStep(id: id, position: position, kind: "boil", name: id, status: status, version: 1)
    step.actualStartAt = start
    return step
}

private func dayPackage(minutes: Double) -> BrewDayPackage {
    BrewDayPackage(
        id: "p",
        batchID: "b",
        contentVersion: 1,
        expiresAt: nil,
        revokedAt: nil,
        batchName: nil,
        batchCode: nil,
        steps: [
            BrewDayPackageStep(
                position: 1, stepID: "s2", kind: "boil", name: "Boil", durationMinutes: minutes, timers: []
            ),
        ]
    )
}

struct BrewReturnTests {
    private let start = Date(timeIntervalSince1970: 1_000_000)

    @Test func showsTheRunningStepWithTheServerLength() {
        let day = BrewReturnRule.day(
            batchID: "b",
            steps: [step("s2", 1, "running", start: start), step("s1", 0, "done")],
            dayPackage: dayPackage(minutes: 60),
            timer: nil,
            now: start.addingTimeInterval(600)
        )
        #expect(day?.number == 2)
        #expect(day?.total == 2)
        #expect(day?.clock?.remaining == 3000)
        #expect(day?.clock?.endsAt == start.addingTimeInterval(3600))
    }

    @Test func showsNoTimerForAPendingOrLongStep() {
        let pending = BrewReturnRule.day(
            batchID: "b", steps: [step("s2", 1, "pending")], dayPackage: dayPackage(minutes: 60),
            timer: nil, now: start
        )
        #expect(pending?.clock == nil)
        let long = BrewReturnRule.day(
            batchID: "b", steps: [step("s2", 1, "running", start: start)],
            dayPackage: dayPackage(minutes: 20160), timer: nil, now: start
        )
        #expect(long?.clock == nil)
    }

    @Test func asksForTheNewestBrewingBatches() {
        #expect(LiveBrewReturnSource.batchFilters.stage == "brewing")
        #expect(LiveBrewReturnSource.batchFilters.sort == "-id")
    }

    @MainActor @Test func showsTheBottomInsetWithoutASidebar() {
        #expect(!BrewReturnInset.showsInset(.sidebar))
        #expect(BrewReturnInset.showsInset(.topBar))
        #expect(BrewReturnInset.showsInset(nil))
    }

    @Test func isEmptyWhenNoStepIsOpen() {
        let day = BrewReturnRule.day(
            batchID: "b", steps: [step("s1", 0, "done")], dayPackage: nil, timer: nil, now: start
        )
        #expect(day == nil)
    }

    @MainActor @Test func keepsTheLastAnswerAfterAFailedReadAndClears() async {
        let answer = RunningBrewDay(batchID: "b", stepName: "Boil", number: 1, total: 2, clock: nil)
        let store = BrewReturnStore()
        await store.refresh(from: FixedSource(result: .success(answer)))
        await store.refresh(from: FixedSource(result: .failure(URLError(.notConnectedToInternet))))
        #expect(store.day == answer)
        store.clear()
        #expect(store.day == nil)
    }

    @Test func equipmentDraftBelongsToOneUser() throws {
        let defaults = try #require(UserDefaults(suiteName: "brew-return-tests"))
        defaults.removePersistentDomain(forName: "brew-return-tests")
        let store = PhoneEquipmentDraftStore(defaults: defaults, userID: "u1")
        let draft = PhoneEquipmentWizardDraft(step: 2, answers: ["batch_volume_l": "20"])
        store.save(draft)
        #expect(store.load() == draft)
        #expect(draft.stepNumber == 3)
        #expect(PhoneEquipmentDraftStore(defaults: defaults, userID: "u2").load() == nil)
        store.clear()
        #expect(store.load() == nil)
    }
}
