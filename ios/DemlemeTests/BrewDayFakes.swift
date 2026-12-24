@testable import Demleme
import Foundation
import Synchronization

/// Brew-day service with fixed answers. `offline` makes every call fail like a lost connection.
actor FakeBrewDayService: BrewDayService {
    var stepsAnswer: [BrewDayStep]
    var latest: BrewDayPackage?
    var created: BrewDayPackage?
    var offline = false
    var stepError: APIError?
    var sendError: APIError?
    var handoffError: FermentationHandoffTransitionError?
    private(set) var createCount = 0
    private(set) var stepCalls: [(change: BrewDayStepChange, version: Int?)] = []
    private(set) var sent: [[BrewDayMeasurement]] = []
    /// Readings of the calls that failed with `sendError`.
    private(set) var refused: [BrewDayMeasurement] = []
    private(set) var handoffCalls: [(batchID: String, readings: FermentationHandoffReadings)] = []
    private(set) var handoffStamps: [FermentationHandoffStamp] = []
    private(set) var moveCalls: [String] = []

    init(steps: [BrewDayStep], latest: BrewDayPackage? = nil, created: BrewDayPackage? = nil) {
        stepsAnswer = steps
        self.latest = latest
        self.created = created
    }

    func setOffline(_ value: Bool) { offline = value }
    func setStepError(_ error: APIError?) { stepError = error }
    func setSendError(_ error: APIError?) { sendError = error }
    func setHandoffError(_ error: FermentationHandoffTransitionError?) { handoffError = error }

    func steps(batchID _: String) async throws -> [BrewDayStep] {
        try checkConnection()
        return stepsAnswer
    }

    func latestPackage(batchID _: String) async throws -> BrewDayPackage? {
        try checkConnection()
        return latest
    }

    func createPackage(batchID _: String) async throws -> BrewDayPackage {
        try checkConnection()
        createCount += 1
        guard let created else { throw APIError.problem(code: "forbidden", status: 403, requestId: nil, title: nil) }
        return created
    }

    func updateStep(batchID _: String, change: BrewDayStepChange, version: Int?) async throws -> BrewDayStep {
        try checkConnection()
        if let stepError { throw stepError }
        stepCalls.append((change, version))
        guard let index = stepsAnswer.firstIndex(where: { $0.id == change.stepID }) else {
            throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
        }
        stepsAnswer[index].status = change.status.rawValue
        stepsAnswer[index].version += 1
        if change.status == .running { stepsAnswer[index].actualStartAt = change.at }
        if change.status == .done { stepsAnswer[index].actualEndAt = change.at }
        return stepsAnswer[index]
    }

    func send(batchID _: String, measurements: [BrewDayMeasurement]) async throws {
        try checkConnection()
        if let sendError {
            refused.append(contentsOf: measurements)
            throw sendError
        }
        sent.append(measurements)
    }

    func handoff(
        batchID: String,
        readings: FermentationHandoffReadings,
        stamp: FermentationHandoffStamp
    ) async throws {
        handoffStamps.append(stamp)
        try checkConnection()
        handoffCalls.append((batchID: batchID, readings: readings))
        if let handoffError { throw handoffError }
    }

    func moveToFermentation(batchID: String) async throws {
        try checkConnection()
        moveCalls.append(batchID)
        if let handoffError { throw handoffError }
    }

    private func checkConnection() throws {
        if offline { throw URLError(.notConnectedToInternet) }
    }
}

/// Device copy in memory.
final class MemoryBrewDayLocalStore: BrewDayLocalStoring {
    private let snapshots = Mutex<[String: BrewDaySnapshot]>([:])
    private let writes = Mutex<[String: [BrewDayPendingWrite]]>([:])
    private let timers = Mutex<[String: BrewDayTimerState]>([:])

    func snapshot(batchID: String) -> BrewDaySnapshot? {
        snapshots.withLock { $0[batchID] }
    }

    func saveSnapshot(_ snapshot: BrewDaySnapshot, batchID: String) {
        snapshots.withLock { $0[batchID] = snapshot }
    }

    func pending(batchID: String) -> [BrewDayPendingWrite] {
        writes.withLock { $0[batchID] ?? [] }
    }

    func savePending(_ writes: [BrewDayPendingWrite], batchID: String) {
        self.writes.withLock { $0[batchID] = writes }
    }

    func timerState(batchID: String) -> BrewDayTimerState? {
        timers.withLock { $0[batchID] }
    }

    func saveTimerState(_ state: BrewDayTimerState?, batchID: String) {
        timers.withLock { $0[batchID] = state }
    }
}

/// Keeps the last alarm list of each batch.
actor FakeBrewDayAlarms: BrewDayAlarmScheduling {
    private(set) var scheduled: [String: [BrewDayAlarm]] = [:]
    private(set) var calls = 0

    func replace(batchID: String, alarms: [BrewDayAlarm]) async {
        scheduled[batchID] = alarms
        calls += 1
    }

    func removeAll() async {
        scheduled = [:]
    }
}

/// Keeps the last Live Activity content of each batch. `nil` means the activity ended.
actor FakeBrewDayActivity: BrewDayActivityShowing {
    private(set) var shown: [String: BrewDayActivitySnapshot?] = [:]

    func show(_ snapshot: BrewDayActivitySnapshot?, batchID: String) async {
        shown[batchID] = .some(snapshot)
    }

    func endAll() async {
        shown = [:]
    }
}

/// A clock that the test moves.
final class FakeClock: Sendable {
    private let value: Mutex<Date>

    init(_ start: Date = Date(timeIntervalSince1970: 1_800_000_000)) {
        value = Mutex(start)
    }

    var now: Date { value.withLock { $0 } }

    func advance(_ seconds: TimeInterval) {
        value.withLock { $0 = $0.addingTimeInterval(seconds) }
    }
}

enum BrewDayFixtures {
    static let batchID = "0192f1c0-7a3b-7000-8000-00000000000c"

    static func step(_ position: Int, kind: String, status: BrewDayStepStatus = .pending) -> BrewDayStep {
        BrewDayStep(
            id: "step-\(position)",
            position: position,
            kind: kind,
            name: kind.capitalized,
            status: status.rawValue,
            version: 1
        )
    }

    static var steps: [BrewDayStep] {
        [step(0, kind: "prepare"), step(1, kind: "mash_step"), step(2, kind: "boil"), step(3, kind: "cool")]
    }

    static func dayPackage(expiresAt: Date?, id: String = "pkg-1") -> BrewDayPackage {
        BrewDayPackage(
            id: id,
            batchID: batchID,
            contentVersion: 1,
            expiresAt: expiresAt,
            revokedAt: nil,
            batchName: "Citra Pale Ale",
            batchCode: "B-12",
            steps: [
                BrewDayPackageStep(
                    position: 2,
                    stepID: "step-2",
                    kind: "boil",
                    name: "Boil",
                    durationMinutes: 60,
                    timers: [
                        BrewDayTimer(label: "Add Magnum (20 g)", atMinute: 0, durationSeconds: 0),
                        BrewDayTimer(label: "Add Cascade (30 g)", atMinute: 50, durationSeconds: 0),
                    ]
                ),
            ]
        )
    }
}
