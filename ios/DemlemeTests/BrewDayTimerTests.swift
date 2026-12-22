@testable import Demleme
import Foundation
import Testing

struct BrewDayTimerMathTests {
    private let start = Date(timeIntervalSince1970: 1_800_000_000)

    private func reading(
        _ state: BrewDayTimerState?,
        after seconds: TimeInterval,
        length: TimeInterval = 3600
    ) -> BrewDayClock {
        BrewDayTimerMath.clock(start: start, duration: length, state: state, now: start.addingTimeInterval(seconds))
    }

    @Test func runningClockCountsDown() {
        let running = reading(nil, after: 600)
        #expect(running.remaining == 3000)
        #expect(running.endsAt == start.addingTimeInterval(3600))
        #expect(!running.isPaused)
        #expect(!running.isOver)
        #expect(abs(running.progress - 600.0 / 3600.0) < 0.0001)
    }

    @Test func pauseStopsTheClockAndMovesTheEnd() {
        var state = BrewDayTimerState(stepID: "s")
        state.pausedAt = start.addingTimeInterval(600)
        let paused = reading(state, after: 900)
        #expect(paused.elapsed == 600)
        #expect(paused.isPaused)
        #expect(paused.endsAt == nil)

        state.pausedAt = nil
        state.pausedSeconds = 300
        let resumed = reading(state, after: 900)
        #expect(resumed.elapsed == 600)
        #expect(resumed.endsAt == start.addingTimeInterval(3900))
    }

    @Test func extraMinutesExtendTheEndOnly() {
        var state = BrewDayTimerState(stepID: "s")
        state.extraSeconds = 120
        let extended = reading(state, after: 0)
        #expect(extended.total == 3720)
        #expect(extended.endsAt == start.addingTimeInterval(3720))
        let timers = [BrewDayTimer(label: "Add Cascade (30 g)", atMinute: 50, durationSeconds: 0)]
        let additions = BrewDayTimerMath.additions(stepID: "s", start: start, timers: timers, state: state, now: start)
        #expect(additions.first?.dueAt == start.addingTimeInterval(3000))
    }

    @Test func overrunIsOver() {
        let over = reading(nil, after: 90, length: 60)
        #expect(over.isOver)
        #expect(over.remaining == 0)
        #expect(over.progress == 1)
    }

    @Test func additionsSkipHoldTimersAndFollowPauses() {
        let timers = [
            BrewDayTimer(label: "Hold", atMinute: 0, durationSeconds: 3600),
            BrewDayTimer(label: "Add Cascade (30 g)", atMinute: 50, durationSeconds: 0),
            BrewDayTimer(label: "Add Magnum (20 g)", atMinute: 0, durationSeconds: 0),
        ]
        var state = BrewDayTimerState(stepID: "s")
        state.pausedSeconds = 120
        let additions = BrewDayTimerMath.additions(stepID: "s", start: start, timers: timers, state: state, now: start)
        #expect(additions.map(\.label) == ["Add Magnum (20 g)", "Add Cascade (30 g)"])
        #expect(additions.last?.dueAt == start.addingTimeInterval(3120))
        #expect(Set(additions.map(\.id)).count == 2)
    }

    @Test func formatShowsMinutesAndHours() {
        #expect(BrewDayTimerMath.format(2832) == "47:12")
        #expect(BrewDayTimerMath.format(59.2) == "01:00")
        #expect(BrewDayTimerMath.format(3900) == "1:05:00")
        #expect(BrewDayTimerMath.format(0) == "00:00")
    }
}

@MainActor
struct BrewDayStoreTimerTests {
    private let clock = FakeClock()
    private let local = MemoryBrewDayLocalStore()
    private let alarms = FakeBrewDayAlarms()

    private var steps: [BrewDayStep] {
        [
            BrewDayFixtures.step(0, kind: "prepare", status: .done),
            BrewDayFixtures.step(1, kind: "mash_step", status: .done),
            BrewDayFixtures.step(2, kind: "boil"),
            BrewDayFixtures.step(3, kind: "cool"),
        ]
    }

    private func makeStore() async -> BrewDayStore {
        let clock = clock
        let dayPackage = BrewDayFixtures.dayPackage(expiresAt: clock.now.addingTimeInterval(7200))
        let service = FakeBrewDayService(steps: steps, latest: dayPackage)
        let store = BrewDayStore(
            batchID: BrewDayFixtures.batchID,
            service: service,
            local: local,
            alarms: alarms,
            now: { clock.now }
        )
        await store.load()
        return store
    }

    private var scheduled: [BrewDayAlarm] {
        get async { await alarms.scheduled[BrewDayFixtures.batchID] ?? [] }
    }

    @Test func startingTheBoilSchedulesTheAdditionAndTheEnd() async throws {
        let store = await makeStore()
        let start = clock.now

        await store.start(try #require(store.currentStep))

        let reading = try #require(store.clock(at: start.addingTimeInterval(600)))
        #expect(reading.remaining == 3000)
        #expect(store.nextAddition(at: start.addingTimeInterval(600))?.label == "Add Cascade (30 g)")
        let list = await scheduled
        // The first wort addition is due at the start, so it has no alarm.
        #expect(list.map(\.fireAt) == [start.addingTimeInterval(3000), start.addingTimeInterval(3600)])
        #expect(list.first?.body == "Add Cascade (30 g)")
        #expect(list.first?.title == "Citra Pale Ale")
    }

    @Test func pauseRemovesTheAlarmsAndResumeMovesThem() async throws {
        let store = await makeStore()
        let start = clock.now
        await store.start(try #require(store.currentStep))

        clock.advance(600)
        await store.pause()
        #expect(await scheduled.isEmpty)
        #expect(store.clock(at: clock.now)?.isPaused == true)

        clock.advance(300)
        await store.resume()
        let list = await scheduled
        #expect(list.map(\.fireAt) == [start.addingTimeInterval(3300), start.addingTimeInterval(3900)])
        #expect(local.timerState(batchID: BrewDayFixtures.batchID)?.pausedSeconds == 300)
    }

    @Test func addMinuteMovesTheEndAlarm() async throws {
        let store = await makeStore()
        let start = clock.now
        await store.start(try #require(store.currentStep))

        await store.addMinute()

        let list = await scheduled
        #expect(list.last?.fireAt == start.addingTimeInterval(3660))
        #expect(store.clock(at: start)?.total == 3660)
    }

    @Test func finishingTheStepClearsTheTimer() async throws {
        let store = await makeStore()
        await store.start(try #require(store.currentStep))
        await store.addMinute()

        await store.finish(try #require(store.runningStep))

        #expect(await scheduled.isEmpty)
        #expect(store.timerState == nil)
        #expect(store.clock(at: clock.now) == nil)
    }

    @Test func stepWithoutLengthHasNoTimer() async throws {
        let store = await makeStore()
        await store.start(try #require(store.currentStep))
        await store.finish(try #require(store.runningStep))

        await store.start(try #require(store.currentStep))

        #expect(store.runningStep?.kind == "cool")
        #expect(store.clock(at: clock.now) == nil)
        #expect(await scheduled.isEmpty)
    }

    @Test func plannedTimesGiveTheLengthWithoutPackage() {
        let store = BrewDayStore(
            batchID: BrewDayFixtures.batchID,
            service: FakeBrewDayService(steps: []),
            local: local
        )
        var step = BrewDayFixtures.step(1, kind: "mash_step")
        step.plannedStartAt = clock.now
        step.plannedEndAt = clock.now.addingTimeInterval(3600)
        #expect(store.duration(of: step) == 3600)
        step.plannedEndAt = clock.now.addingTimeInterval(14 * 86400)
        #expect(store.duration(of: step) == nil)
    }
}
