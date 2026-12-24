@testable import Demleme
import Foundation
import Synchronization
import Testing

@MainActor
struct BrewDayStoreTests {
    private let clock = FakeClock()
    private let local = MemoryBrewDayLocalStore()

    private func makeStore(_ service: FakeBrewDayService) -> BrewDayStore {
        let clock = clock
        let ids = IDSource()
        return BrewDayStore(
            batchID: BrewDayFixtures.batchID,
            service: service,
            local: local,
            now: { clock.now },
            makeID: { ids.next() }
        )
    }

    @Test func handoffRetryKeepsTheReadingIDs() async throws {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)
        let readings = FermentationHandoffReadings(originalGravity: 1.05, volumeL: 20)
        await service.setOffline(true)
        try? await store.handoff(readings: readings)
        await service.setOffline(false)

        try await store.handoff(readings: readings)
        try await store.handoff(readings: readings)

        let stamps = await service.handoffStamps
        #expect(stamps.count == 3)
        #expect(stamps[0] == stamps[1])
        #expect(stamps[1].gravityID != stamps[2].gravityID)
        #expect(stamps[0].gravityID != stamps[0].volumeID)
    }

    @Test func readingRetryAfterAServerErrorKeepsTheID() async {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)
        await service.setSendError(.unexpected(status: 500))
        #expect(await !store.record(.gravity, text: "1.050"))
        clock.advance(30)
        #expect(await !store.record(.gravity, text: "1,050"))
        await service.setSendError(nil)

        #expect(await store.record(.gravity, text: "1.050"))
        #expect(await store.record(.gravity, text: "1.050"))

        let refused = await service.refused
        let sent = await service.sent.flatMap { $0 }
        #expect(refused.count == 2)
        #expect(sent.count == 2)
        #expect(refused[0] == refused[1])
        #expect(refused[0] == sent[0])
        #expect(sent[0].id != sent[1].id)
    }

    @Test func readingAfterTwoMinutesIsANewReading() async {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)
        await service.setSendError(.unexpected(status: 500))
        #expect(await !store.record(.gravity, text: "1.050"))
        clock.advance(90)
        #expect(await !store.record(.gravity, text: "1.050"))
        clock.advance(31)
        await service.setSendError(nil)

        #expect(await store.record(.gravity, text: "1.050"))

        let refused = await service.refused
        let sent = await service.sent.flatMap { $0 }
        #expect(refused.count == 2)
        #expect(refused.first?.id == refused.last?.id)
        #expect(sent.first?.id != refused.first?.id)
        #expect(sent.first?.measuredAt == clock.now)
    }

    @Test func changedReadingGetsANewID() async {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)
        await service.setSendError(.unexpected(status: 500))
        #expect(await !store.record(.gravity, text: "1.050"))
        await service.setSendError(nil)

        #expect(await store.record(.gravity, text: "1.048"))

        let refused = await service.refused
        let sent = await service.sent.flatMap { $0 }
        #expect(refused.first?.id != sent.first?.id)
    }

    @Test func loadShowsStepsAndKeepsUsablePackage() async {
        let dayPackage = BrewDayFixtures.dayPackage(expiresAt: clock.now.addingTimeInterval(3600))
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps, latest: dayPackage)
        let store = makeStore(service)

        await store.load()

        #expect(store.phase == .ready)
        #expect(store.steps.count == 4)
        #expect(store.dayPackage == dayPackage)
        #expect(store.currentStep?.id == "step-0")
        #expect(store.nextStep?.id == "step-1")
        #expect(store.currentStepNumber == 1)
        #expect(await service.createCount == 0)
        #expect(local.snapshot(batchID: BrewDayFixtures.batchID)?.steps.count == 4)
    }

    @Test func loadAsksForANewPackageWhenTheLatestExpired() async {
        let expired = BrewDayFixtures.dayPackage(expiresAt: clock.now.addingTimeInterval(-60))
        let fresh = BrewDayFixtures.dayPackage(expiresAt: clock.now.addingTimeInterval(3600), id: "pkg-2")
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps, latest: expired, created: fresh)
        let store = makeStore(service)

        await store.load()

        #expect(store.dayPackage?.id == "pkg-2")
        #expect(await service.createCount == 1)
    }

    @Test func loadWithoutPackagePermissionStillShowsSteps() async {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)

        await store.load()

        #expect(store.phase == .ready)
        #expect(store.dayPackage == nil)
    }

    @Test func finishSendsDoneWithTheStepVersion() async throws {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)
        await store.load()

        await store.finish(try #require(store.currentStep))

        let calls = await service.stepCalls
        #expect(calls.count == 1)
        #expect(calls.first?.change.status == .done)
        #expect(calls.first?.change.at == clock.now)
        #expect(calls.first?.version == 1)
        #expect(store.steps[0].stepStatus == .done)
        #expect(store.currentStep?.id == "step-1")
        #expect(store.pending.isEmpty)
    }

    @Test func staleStepShowsTheStaleNotice() async throws {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        await service.setStepError(.problem(code: "version_mismatch", status: 412, requestId: nil, title: nil))
        let store = makeStore(service)
        await store.load()

        await store.start(try #require(store.currentStep))

        #expect(store.notice == .stale)
        #expect(store.steps[0].stepStatus == .pending)
    }

    @Test func offlineFinishWaitsAndIsSentLaterWithoutVersion() async throws {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)
        await store.load()
        await service.setOffline(true)

        await store.finish(try #require(store.currentStep))

        #expect(store.steps[0].stepStatus == .done)
        #expect(store.steps[0].actualEndAt == clock.now)
        #expect(store.pending.count == 1)
        #expect(local.pending(batchID: BrewDayFixtures.batchID).count == 1)

        await service.setOffline(false)
        clock.advance(120)
        await store.sendPending()

        let calls = await service.stepCalls
        #expect(calls.count == 1)
        #expect(calls.first?.version == nil)
        // The device time of the change is sent, not the time of the send.
        #expect(calls.first?.change.at == clock.now.addingTimeInterval(-120))
        #expect(store.pending.isEmpty)
        #expect(local.pending(batchID: BrewDayFixtures.batchID).isEmpty)
    }

    @Test func offlineLoadShowsTheSavedCopyWithWaitingChanges() async throws {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let first = makeStore(service)
        await first.load()
        await service.setOffline(true)
        await first.start(try #require(first.currentStep))

        let second = makeStore(service)
        await second.load()

        #expect(second.phase == .ready)
        #expect(second.showsSavedCopy)
        #expect(second.steps[0].stepStatus == .running)
        #expect(second.pending.count == 1)
    }

    @Test func offlineLoadWithoutCopyFails() async {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        await service.setOffline(true)
        let store = makeStore(service)

        await store.load()

        #expect(store.phase == .failed(requestID: nil))
    }

    @Test func recordParsesACommaAndNamesThePackage() async {
        let dayPackage = BrewDayFixtures.dayPackage(expiresAt: clock.now.addingTimeInterval(3600))
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps, latest: dayPackage)
        let store = makeStore(service)
        await store.load()

        let stored = await store.record(.gravity, text: " 1,044 ")

        #expect(stored)
        let sent = await service.sent
        #expect(sent.count == 1)
        #expect(sent.first?.first?.kind == .gravity)
        #expect(sent.first?.first?.value == 1.044)
        #expect(sent.first?.first?.packageID == "pkg-1")
        #expect(sent.first?.first?.id == "id-1")
        #expect(store.recorded.count == 1)
    }

    @Test func recordRefusesText() async {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let store = makeStore(service)
        await store.load()

        let stored = await store.record(.ph, text: "abc")

        #expect(!stored)
        #expect(store.notice == .invalidValue)
        #expect(await service.sent.isEmpty)
    }

    @Test func offlineReadingWaitsAndDropsAnExpiredPackage() async {
        let dayPackage = BrewDayFixtures.dayPackage(expiresAt: clock.now.addingTimeInterval(600))
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps, latest: dayPackage)
        let store = makeStore(service)
        await store.load()
        await service.setOffline(true)

        #expect(await store.record(.temperature, text: "66.5"))
        #expect(store.isPending(store.recorded[0]))

        clock.advance(1200)
        await service.setOffline(false)
        await store.sendPending()

        let sent = await service.sent
        #expect(sent.count == 1)
        #expect(sent.first?.first?.value == 66.5)
        #expect(sent.first?.first?.packageID == nil)
        #expect(store.pending.isEmpty)
    }

    @Test func numberParsing() {
        #expect(BrewDayStore.number("5,38") == 5.38)
        #expect(BrewDayStore.number("28.4") == 28.4)
        #expect(BrewDayStore.number("") == nil)
        #expect(BrewDayStore.number("nan") == nil)
    }
}

/// Gives "id-1", "id-2", ... in order.
final class IDSource: Sendable {
    private let counter = Mutex(0)

    func next() -> String {
        counter.withLock { value in
            value += 1
            return "id-\(value)"
        }
    }
}
