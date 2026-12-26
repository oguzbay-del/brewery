import Foundation
import Observation

/// State of the brew-day screen (E04, `pane-bd`): the steps, the package, step close and
/// readings. The server checks every permission and calculates everything; the store only
/// sends what the user did.
@MainActor
@Observable
final class BrewDayStore {
    enum Phase: Equatable {
        case loading
        case ready
        case empty
        case failed(requestID: String?)
    }

    enum Notice: Equatable {
        /// The step changed on the server (`If-Match` mismatch).
        case stale
        /// The server refused the write (403).
        case readOnly
        case stepFailed
        case measurementFailed
        case invalidValue
    }

    private(set) var phase: Phase = .loading
    private(set) var steps: [BrewDayStep] = []
    private(set) var dayPackage: BrewDayPackage?
    /// True when the screen shows the device copy because the server cannot be reached.
    private(set) var showsSavedCopy = false
    private(set) var pending: [BrewDayPendingWrite] = []
    private(set) var notice: Notice?
    private(set) var isBusy = false
    /// Readings entered on this screen, newest first.
    private(set) var recorded: [BrewDayMeasurement] = []
    /// Ids of waiting readings that the server refused. The list shows them as not saved.
    private(set) var rejected: Set<String> = []
    /// Pause and extra time of the running step (device only).
    private(set) var timerState: BrewDayTimerState?

    let batchID: String
    private let service: any BrewDayService
    private let local: any BrewDayLocalStoring
    private let alarms: any BrewDayAlarmScheduling
    private let activity: any BrewDayActivityShowing
    private let now: @Sendable () -> Date
    private let makeID: @Sendable () -> String
    private let locale: Locale
    private var isSending = false
    /// True when the handoff readings are saved but the batch did not move yet.
    private var handoffReadingsSaved = false
    @ObservationIgnored
    private var handoffStamp = DraftIdentity<FermentationHandoffReadings, FermentationHandoffStamp>()
    /// Readings that the server did not accept. A retry with the same value sends the same id.
    @ObservationIgnored
    private var unsavedReadings: [BrewDayMeasurementKind: BrewDayMeasurement] = [:]

    init(
        batchID: String,
        service: any BrewDayService,
        local: any BrewDayLocalStoring,
        alarms: any BrewDayAlarmScheduling = NoBrewDayAlarms(),
        activity: any BrewDayActivityShowing = NoBrewDayActivity(),
        now: @escaping @Sendable () -> Date = { Date() },
        makeID: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() },
        locale: Locale = .current
    ) {
        self.batchID = batchID
        self.service = service
        self.local = local
        self.alarms = alarms
        self.activity = activity
        self.now = now
        self.makeID = makeID
        self.locale = locale
    }

    /// The running step, else the first pending step.
    var currentStep: BrewDayStep? {
        steps.first { $0.stepStatus == .running } ?? steps.first { $0.stepStatus == .pending }
    }

    /// The first pending step after the current step.
    var nextStep: BrewDayStep? {
        guard let current = currentStep else { return nil }
        return steps.first { $0.position > current.position && $0.stepStatus == .pending }
    }

    /// 1-based place of the current step, for "4/7".
    var currentStepNumber: Int? {
        guard let current = currentStep, let index = steps.firstIndex(of: current) else { return nil }
        return index + 1
    }

    var batchTitle: String? { dayPackage?.batchName }

    func isPending(_ measurement: BrewDayMeasurement) -> Bool {
        pending.contains(.measurement(measurement))
    }

    func isRejected(_ measurement: BrewDayMeasurement) -> Bool {
        rejected.contains(measurement.id)
    }

    func clearNotice() {
        notice = nil
    }

    func load() async {
        pending = local.pending(batchID: batchID)
        timerState = local.timerState(batchID: batchID)
        if steps.isEmpty { phase = .loading }
        do {
            let loaded = try await service.steps(batchID: batchID)
            dayPackage = await loadPackage()
            steps = loaded
            showsSavedCopy = false
            local.saveSnapshot(BrewDaySnapshot(steps: loaded, dayPackage: dayPackage, savedAt: now()), batchID: batchID)
            phase = loaded.isEmpty ? .empty : .ready
            for case let .step(change) in pending { applyLocally(change) }
            await sendPending()
        } catch {
            loadFailed(error)
        }
        await updateReminders()
    }

    func start(_ step: BrewDayStep) async {
        await change(step, to: .running)
        await updateReminders()
    }

    func finish(_ step: BrewDayStep) async {
        await change(step, to: .done)
        await updateReminders()
    }

    /// Saves the handoff readings and moves the batch to fermentation. A retry after a failed
    /// transition moves the batch without saving the readings again.
    func handoff(readings: FermentationHandoffReadings) async throws {
        if handoffReadingsSaved {
            do {
                try await service.moveToFermentation(batchID: batchID)
                handoffReadingsSaved = false
            } catch {
                throw FermentationHandoffTransitionError()
            }
            return
        }
        let stamp = handoffStamp.identity(for: readings) {
            FermentationHandoffStamp(gravityID: makeID(), volumeID: makeID(), measuredAt: now())
        }
        do {
            try await service.handoff(batchID: batchID, readings: readings, stamp: stamp)
            handoffStamp.clear()
            handoffReadingsSaved = false
        } catch let error as FermentationHandoffTransitionError {
            handoffReadingsSaved = true
            throw error
        }
    }

    /// Records a reading. `text` accepts a comma or a point as the decimal mark.
    /// Returns `true` when the reading is stored or waits for the connection.
    @discardableResult
    func record(_ kind: BrewDayMeasurementKind, text: String) async -> Bool {
        // A volume is an amount ("1,000" is not one litre); "1.050" is a gravity.
        guard let value = kind == .volume ? DailyInput.amount(text, locale: locale) : Self.number(text) else {
            notice = .invalidValue
            return false
        }
        let measurement = reading(kind, value: value)
        unsavedReadings[kind] = nil
        notice = nil
        if !pending.isEmpty { await sendPending() }
        if !pending.isEmpty {
            enqueue(.measurement(measurement))
            recorded.insert(measurement, at: 0)
            return true
        }
        do {
            try await service.send(batchID: batchID, measurements: [measurement])
            recorded.insert(measurement, at: 0)
            return true
        } catch {
            if BrewDayConnection.isOffline(error) {
                enqueue(.measurement(measurement))
                recorded.insert(measurement, at: 0)
                return true
            }
            unsavedReadings[kind] = measurement
            notice = APIError.unwrap(error)?.status == 403 ? .readOnly : .measurementFailed
            return false
        }
    }

    /// Sends the waiting writes in order. It stops at the first write that can succeed later.
    func sendPending() async {
        guard !isSending else { return }
        isSending = true
        defer { isSending = false }
        var stepRefused = false
        // The token of another user must not send the writes of this user.
        while let write = pending.first, local.isCurrentUser {
            do {
                try await send(write)
            } catch {
                // A lost connection, a closed session or a busy server: the write waits.
                guard APIError.isFinalRefusal(error) else { return }
                // The server refused the write; a repeat cannot succeed.
                if case let .measurement(measurement) = write {
                    notice = .measurementFailed
                    rejected.insert(measurement.id)
                    // A reading from an earlier start of the app is not in the list yet.
                    if !recorded.contains(where: { $0.id == measurement.id }) { recorded.insert(measurement, at: 0) }
                } else {
                    notice = .stepFailed
                    stepRefused = true
                }
            }
            pending.removeFirst()
            local.savePending(pending, batchID: batchID)
        }
        // A refused step change is still on the screen. The server steps replace it.
        if stepRefused, let fresh = try? await service.steps(batchID: batchID) {
            steps = fresh
            for case let .step(change) in pending { applyLocally(change) }
            saveSnapshot()
        }
    }

    /// Parses a decimal number with a comma or a point.
    nonisolated static func number(_ text: String) -> Double? {
        let cleaned = text.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
        guard !cleaned.isEmpty, let value = Double(cleaned), value.isFinite else { return nil }
        return value
    }
}

private extension BrewDayStore {
    /// The longest time after the first try in which the same value counts as a retry.
    static var retryWindow: TimeInterval { 120 }

    /// The reading to send. A retry keeps the id and the time of the unsaved reading.
    func reading(_ kind: BrewDayMeasurementKind, value: Double) -> BrewDayMeasurement {
        let date = now()
        let unsaved = unsavedReadings[kind].flatMap {
            $0.value == value && date.timeIntervalSince($0.measuredAt) <= Self.retryWindow ? $0 : nil
        }
        return BrewDayMeasurement(
            id: unsaved?.id ?? makeID(),
            kind: kind,
            value: value,
            measuredAt: unsaved?.measuredAt ?? date,
            packageID: dayPackage?.isUsable(at: date) == true ? dayPackage?.id : nil
        )
    }

    func loadPackage() async -> BrewDayPackage? {
        let latest = try? await service.latestPackage(batchID: batchID)
        if let latest, latest.isUsable(at: now()) { return latest }
        // No usable package: ask for a new one. A user without the plan permission, or a server
        // without a signing key, gets none; the steps still work.
        return (try? await service.createPackage(batchID: batchID)) ?? latest
    }

    func loadFailed(_ error: any Error) {
        if BrewDayConnection.isOffline(error), let snapshot = local.snapshot(batchID: batchID) {
            steps = snapshot.steps
            dayPackage = snapshot.dayPackage
            for case let .step(change) in pending { applyLocally(change) }
            showsSavedCopy = true
            phase = steps.isEmpty ? .empty : .ready
            return
        }
        if !steps.isEmpty, BrewDayConnection.isOffline(error) {
            showsSavedCopy = true
            return
        }
        phase = .failed(requestID: APIError.unwrap(error)?.requestId)
    }

    func change(_ step: BrewDayStep, to status: BrewDayStepStatus) async {
        guard !isBusy else { return }
        isBusy = true
        defer { isBusy = false }
        notice = nil
        let change = BrewDayStepChange(stepID: step.id, status: status, at: now())
        if !pending.isEmpty { await sendPending() }
        if !pending.isEmpty {
            enqueue(.step(change))
            applyLocally(change)
            return
        }
        do {
            let updated = try await service.updateStep(batchID: batchID, change: change, version: step.version)
            replace(updated)
            saveSnapshot()
        } catch {
            if BrewDayConnection.isOffline(error) {
                enqueue(.step(change))
                applyLocally(change)
                return
            }
            notice = Self.notice(for: error)
        }
    }

    func send(_ write: BrewDayPendingWrite) async throws {
        switch write {
        case let .measurement(measurement):
            var item = measurement
            let usable = dayPackage.map { $0.id == item.packageID && $0.isUsable(at: now()) } ?? false
            if item.packageID != nil, !usable {
                // The server refuses a measurement with an expired or revoked package.
                item.packageID = nil
            }
            try await service.send(batchID: batchID, measurements: [item])
        case let .step(change):
            let updated = try await service.updateStep(batchID: batchID, change: change, version: nil)
            replace(updated)
            saveSnapshot()
        }
    }

    func enqueue(_ write: BrewDayPendingWrite) {
        pending.append(write)
        local.savePending(pending, batchID: batchID)
    }

    func applyLocally(_ change: BrewDayStepChange) {
        guard let index = steps.firstIndex(where: { $0.id == change.stepID }) else { return }
        steps[index].status = change.status.rawValue
        switch change.status {
        case .running:
            steps[index].actualStartAt = steps[index].actualStartAt ?? change.at
        case .done:
            steps[index].actualStartAt = steps[index].actualStartAt ?? change.at
            steps[index].actualEndAt = steps[index].actualEndAt ?? change.at
        case .pending, .skipped:
            break
        }
    }

    func replace(_ step: BrewDayStep) {
        guard let index = steps.firstIndex(where: { $0.id == step.id }) else { return }
        steps[index] = step
    }

    func saveSnapshot() {
        local.saveSnapshot(BrewDaySnapshot(steps: steps, dayPackage: dayPackage, savedAt: now()), batchID: batchID)
    }

    static func notice(for error: any Error) -> Notice {
        guard let apiError = APIError.unwrap(error) else { return .stepFailed }
        switch apiError.status {
        case 412: return .stale
        case 403, 409: return .readOnly
        default: return .stepFailed
        }
    }
}

// MARK: - Timer and alarms

extension BrewDayStore {
    /// The running step, if any.
    var runningStep: BrewDayStep? {
        steps.first { $0.stepStatus == .running }
    }

    /// Planned length of a step in seconds: the package length, else the planned start and end.
    /// `nil` when the step has no length or is too long for a brew-day timer.
    func duration(of step: BrewDayStep) -> TimeInterval? {
        var seconds: TimeInterval?
        if let minutes = dayPackage?.packageStep(for: step)?.durationMinutes {
            seconds = minutes * 60
        } else if let start = step.plannedStartAt, let end = step.plannedEndAt {
            seconds = end.timeIntervalSince(start)
        }
        guard let seconds, seconds > 0, seconds <= BrewDayTimerMath.maxTimerSeconds else { return nil }
        return seconds
    }

    /// The timer of the running step at `date`, or `nil` when the step has no timer.
    func clock(at date: Date) -> BrewDayClock? {
        guard let step = runningStep, let start = step.actualStartAt, let length = duration(of: step) else {
            return nil
        }
        return BrewDayTimerMath.clock(start: start, duration: length, state: timer(for: step), now: date)
    }

    /// Addition alarms of the running step that are not more than one minute past at `date`.
    func additions(at date: Date) -> [BrewDayAddition] {
        guard let step = runningStep, let start = step.actualStartAt,
              let timers = dayPackage?.packageStep(for: step)?.timers
        else { return [] }
        return BrewDayTimerMath.additions(
            stepID: step.id,
            start: start,
            timers: timers,
            state: timer(for: step),
            now: date
        )
        .filter { $0.dueAt.timeIntervalSince(date) > -60 && timer(for: step)?.addedIDs?.contains($0.id) != true }
    }

    func nextAddition(at date: Date) -> BrewDayAddition? {
        additions(at: date).first
    }

    /// Confirms one addition of the running step: its card and alarm go. The step stays open.
    func markAdded(_ addition: BrewDayAddition) async {
        guard let step = runningStep else { return }
        var current = timer(for: step) ?? BrewDayTimerState(stepID: step.id)
        current.addedIDs = (current.addedIDs ?? []).union([addition.id])
        saveTimer(current)
        await updateReminders()
    }

    func pause() async {
        guard let step = runningStep, clock(at: now()) != nil else { return }
        var current = timer(for: step) ?? BrewDayTimerState(stepID: step.id)
        guard current.pausedAt == nil else { return }
        current.pausedAt = now()
        saveTimer(current)
        await updateReminders()
    }

    func resume() async {
        guard let step = runningStep, var current = timer(for: step), let pausedAt = current.pausedAt else { return }
        current.pausedSeconds += max(0, now().timeIntervalSince(pausedAt))
        current.pausedAt = nil
        saveTimer(current)
        await updateReminders()
    }

    /// Adds one minute to the end of the running step.
    func addMinute() async {
        guard let step = runningStep, clock(at: now()) != nil else { return }
        var current = timer(for: step) ?? BrewDayTimerState(stepID: step.id)
        current.extraSeconds += 60
        saveTimer(current)
        await updateReminders()
    }

    /// Schedules the alarms of the running step again: its end and the additions to come.
    /// A paused timer has no alarms.
    func updateReminders() async {
        // The session ended: `BrewDaySessionEnd` removed the reminders; do not add them again.
        guard local.isCurrentUser else { return }
        if let current = timerState, current.stepID != runningStep?.id {
            saveTimer(nil)
        }
        let date = now()
        await alarms.replace(batchID: batchID, alarms: plannedAlarms(at: date))
        await activity.show(activitySnapshot(at: date), batchID: batchID)
    }

    /// The Live Activity content of the running step at `date`, or `nil` when no step runs.
    func activitySnapshot(at date: Date) -> BrewDayActivitySnapshot? {
        guard let step = runningStep else { return nil }
        let reading = clock(at: date)
        let next = additions(at: date).first { $0.dueAt > date }
        let running = reading.flatMap { $0.isPaused ? nil : $0 }
        let state = BrewDayActivityAttributes.ContentState(
            stepName: step.name,
            stepPosition: currentStepNumber.map { "\($0)/\(steps.count)" } ?? "",
            timerStart: running?.endsAt.map { $0.addingTimeInterval(-(running?.total ?? 0)) },
            timerEnd: running?.endsAt,
            pausedText: reading?.isPaused == true ? reading.map { BrewDayTimerMath.format($0.remaining) } : nil,
            nextAddition: next?.label,
            nextAdditionAt: next?.dueAt
        )
        return BrewDayActivitySnapshot(
            batchName: dayPackage?.batchName ?? BrewDayText.title,
            nextLabel: BrewDayText.nextAddition,
            state: state
        )
    }

    func plannedAlarms(at date: Date) -> [BrewDayAlarm] {
        guard let step = runningStep, let reading = clock(at: date), !reading.isPaused else { return [] }
        let title = dayPackage?.batchName ?? BrewDayText.title
        var list = additions(at: date)
            .filter { $0.dueAt > date }
            .map { BrewDayAlarm(id: $0.id, title: title, body: $0.label, fireAt: $0.dueAt) }
        if let endsAt = reading.endsAt, endsAt > date {
            let body = BrewDayText.timeUp(step.name)
            list.append(BrewDayAlarm(id: "\(step.id).end", title: title, body: body, fireAt: endsAt))
        }
        return list
    }

    private func timer(for step: BrewDayStep) -> BrewDayTimerState? {
        timerState?.stepID == step.id ? timerState : nil
    }

    private func saveTimer(_ state: BrewDayTimerState?) {
        timerState = state
        local.saveTimerState(state, batchID: batchID)
    }
}
