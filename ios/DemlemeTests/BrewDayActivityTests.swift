@testable import Demleme
import Foundation
import Testing

@MainActor
struct BrewDayActivityTests {
    private let clock = FakeClock()
    private let activity = FakeBrewDayActivity()

    private func makeStore() async -> BrewDayStore {
        let clock = clock
        let steps = [
            BrewDayFixtures.step(0, kind: "prepare", status: .done),
            BrewDayFixtures.step(1, kind: "mash_step", status: .done),
            BrewDayFixtures.step(2, kind: "boil"),
            BrewDayFixtures.step(3, kind: "cool"),
        ]
        let dayPackage = BrewDayFixtures.dayPackage(expiresAt: clock.now.addingTimeInterval(7200))
        let store = BrewDayStore(
            batchID: BrewDayFixtures.batchID,
            service: FakeBrewDayService(steps: steps, latest: dayPackage),
            local: MemoryBrewDayLocalStore(),
            activity: activity,
            now: { clock.now }
        )
        await store.load()
        return store
    }

    private var shown: BrewDayActivitySnapshot? {
        get async { await activity.shown[BrewDayFixtures.batchID] ?? nil }
    }

    @Test func runningStepShowsTimerAndNextAddition() async throws {
        let store = await makeStore()
        let start = clock.now

        await store.start(try #require(store.currentStep))

        let snapshot = try #require(await shown)
        #expect(snapshot.batchName == "Citra Pale Ale")
        #expect(snapshot.state.stepName == "Boil")
        #expect(snapshot.state.stepPosition == "3/4")
        #expect(snapshot.state.timerStart == start)
        #expect(snapshot.state.timerEnd == start.addingTimeInterval(3600))
        #expect(snapshot.state.pausedText == nil)
        #expect(snapshot.state.nextAddition == "Add Cascade (30 g)")
        #expect(snapshot.state.nextAdditionAt == start.addingTimeInterval(3000))
    }

    @Test func pausedStepShowsFixedText() async throws {
        let store = await makeStore()
        await store.start(try #require(store.currentStep))
        clock.advance(600)

        await store.pause()

        let snapshot = try #require(await shown)
        #expect(snapshot.state.timerEnd == nil)
        #expect(snapshot.state.pausedText == "50:00")
    }

    @Test func noRunningStepEndsTheActivity() async throws {
        let store = await makeStore()
        await store.start(try #require(store.currentStep))

        await store.finish(try #require(store.runningStep))

        #expect(await shown == nil)
        #expect(await activity.shown.keys.contains(BrewDayFixtures.batchID))
    }
}
