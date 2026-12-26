@testable import Demleme
import Foundation
import Synchronization
import Testing

/// The signed-in user id in memory.
final class MemorySignedInUser: SignedInUserStore {
    private let value: Mutex<String?>

    init(_ userID: String? = nil) {
        value = Mutex(userID)
    }

    func userID() -> String? {
        value.withLock { $0 }
    }

    func save(_ userID: String?) {
        value.withLock { $0 = userID?.lowercased() }
    }
}

/// The brew-day data of one user must not be shown or sent for another user.
@MainActor
struct BrewDayUserTests {
    private let userA = "0192f1c0-7a3b-7000-8000-0000000000aa"
    private let userB = "0192f1c0-7a3b-7000-8000-0000000000bb"
    private let directory = FileManager.default.temporaryDirectory
        .appendingPathComponent("brew-day-\(UUID().uuidString)", isDirectory: true)

    private var write: BrewDayPendingWrite {
        .step(BrewDayStepChange(stepID: "step-0", status: .done, at: Date(timeIntervalSince1970: 1_800_000_000)))
    }

    private func store(_ service: FakeBrewDayService, _ local: any BrewDayLocalStoring) -> BrewDayStore {
        BrewDayStore(batchID: BrewDayFixtures.batchID, service: service, local: local)
    }

    @Test func eachUserReadsOnlyTheOwnFiles() {
        let users = MemorySignedInUser(userA)
        let first = FileBrewDayLocalStore(directory: directory, users: users)
        first.savePending([write], batchID: BrewDayFixtures.batchID)

        users.save(userB)
        let second = FileBrewDayLocalStore(directory: directory, users: users)
        #expect(!first.isCurrentUser)
        #expect(second.pending(batchID: BrewDayFixtures.batchID).isEmpty)
        second.savePending([], batchID: BrewDayFixtures.batchID)

        users.save(userA)
        let again = FileBrewDayLocalStore(directory: directory, users: users)
        #expect(again.pending(batchID: BrewDayFixtures.batchID) == [write])
    }

    @Test func aFileWithoutAUserGoesToTheCurrentUserOneTime() {
        let users = MemorySignedInUser()
        FileBrewDayLocalStore(directory: directory, users: users)
            .savePending([write], batchID: BrewDayFixtures.batchID)

        users.save(userA)
        let first = FileBrewDayLocalStore(directory: directory, users: users)
        #expect(first.pending(batchID: BrewDayFixtures.batchID) == [write])

        users.save(userB)
        let second = FileBrewDayLocalStore(directory: directory, users: users)
        #expect(second.pending(batchID: BrewDayFixtures.batchID).isEmpty)
    }

    @Test func waitingWritesAreNotSentAsAnotherUser() async {
        let users = MemorySignedInUser(userA)
        let local = FileBrewDayLocalStore(directory: directory, users: users)
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let brewDay = store(service, local)
        await service.setOffline(true)
        #expect(await brewDay.record(.gravity, text: "1.050"))
        await service.setOffline(false)

        users.save(userB)
        await brewDay.sendPending()

        #expect(await service.sent.isEmpty)
        #expect(local.pending(batchID: BrewDayFixtures.batchID).count == 1)
    }

    @Test(arguments: [401, 408, 429, 500, 503])
    func aWriteThatCanSucceedLaterStays(status: Int) async {
        let local = MemoryBrewDayLocalStore()
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let brewDay = store(service, local)
        await service.setOffline(true)
        #expect(await brewDay.record(.gravity, text: "1.050"))
        await service.setOffline(false)
        await service.setSendError(.unexpected(status: status))

        await brewDay.sendPending()

        #expect(brewDay.pending.count == 1)
        #expect(local.pending(batchID: BrewDayFixtures.batchID).count == 1)
        #expect(brewDay.notice == nil)
    }

    @Test func aFinalRefusalRemovesTheWriteAndShowsIt() async {
        let local = MemoryBrewDayLocalStore()
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let brewDay = store(service, local)
        await service.setOffline(true)
        #expect(await brewDay.record(.gravity, text: "1.050"))
        await service.setOffline(false)
        await service.setSendError(.unexpected(status: 422))

        await brewDay.sendPending()

        #expect(brewDay.pending.isEmpty)
        #expect(brewDay.notice == .measurementFailed)
        #expect(brewDay.recorded.count == 1)
        #expect(brewDay.recorded.allSatisfy { brewDay.rejected.contains($0.id) })
    }

    @Test func aGroupedVolumeIsNotRecorded() async {
        let service = FakeBrewDayService(steps: BrewDayFixtures.steps)
        let brewDay = BrewDayStore(
            batchID: BrewDayFixtures.batchID,
            service: service,
            local: MemoryBrewDayLocalStore(),
            locale: Locale(identifier: "en_US")
        )

        #expect(await !brewDay.record(.volume, text: "1,000"))
        #expect(brewDay.notice == .invalidValue)
        #expect(await brewDay.record(.gravity, text: "1,050"))
    }

    @Test func theSessionEndRemovesAlarmsAndActivities() async {
        let alarms = FakeBrewDayAlarms()
        let activity = FakeBrewDayActivity()
        await alarms.replace(batchID: "b", alarms: [BrewDayAlarm(id: "a", title: "t", body: "b", fireAt: .now)])
        await activity.show(nil, batchID: "b")

        await BrewDaySessionEnd(alarms: alarms, activity: activity).run()

        #expect(await alarms.scheduled.isEmpty)
        #expect(await activity.shown.isEmpty)
    }
}
