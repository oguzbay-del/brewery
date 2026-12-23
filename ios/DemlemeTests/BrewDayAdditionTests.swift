import Foundation
import Testing

@testable import Demleme

@MainActor
struct BrewDayAdditionTests {
    private let clock = FakeClock()
    private let local = MemoryBrewDayLocalStore()
    private let alarms = FakeBrewDayAlarms()

    @Test("A confirmed addition leaves the card and the alarms; the boil stays open")
    func added() async throws {
        let clock = clock
        let steps = [BrewDayFixtures.step(2, kind: "boil")]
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
        let start = clock.now
        await store.start(try #require(store.currentStep))
        clock.advance(600)
        let addition = try #require(store.nextAddition(at: clock.now))

        await store.markAdded(addition)

        #expect(store.nextAddition(at: clock.now) == nil)
        #expect(store.runningStep?.kind == "boil")
        let list = await alarms.scheduled[BrewDayFixtures.batchID] ?? []
        #expect(list.map(\.fireAt) == [start.addingTimeInterval(3600)])
        #expect(local.timerState(batchID: BrewDayFixtures.batchID)?.addedIDs == [addition.id])
    }

    @Test("The button texts exist in both languages")
    func texts() {
        for key in ["added", "open_reading"] {
            #expect(BrewDayText.local(key, locale: .tr) != key)
            #expect(BrewDayText.local(key, locale: .en) != key)
        }
    }
}
