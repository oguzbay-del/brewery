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

    let batchID: String
    private let service: any BrewDayService
    private let local: any BrewDayLocalStoring
    private let now: @Sendable () -> Date
    private let makeID: @Sendable () -> String
    private var isSending = false

    init(
        batchID: String,
        service: any BrewDayService,
        local: any BrewDayLocalStoring,
        now: @escaping @Sendable () -> Date = { Date() },
        makeID: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() }
    ) {
        self.batchID = batchID
        self.service = service
        self.local = local
        self.now = now
        self.makeID = makeID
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

    func clearNotice() {
        notice = nil
    }

    func load() async {
        pending = local.pending(batchID: batchID)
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
    }

    func start(_ step: BrewDayStep) async {
        await change(step, to: .running)
    }

    func finish(_ step: BrewDayStep) async {
        await change(step, to: .done)
    }

    /// Records a reading. `text` accepts a comma or a point as the decimal mark.
    /// Returns `true` when the reading is stored or waits for the connection.
    @discardableResult
    func record(_ kind: BrewDayMeasurementKind, text: String) async -> Bool {
        guard let value = Self.number(text) else {
            notice = .invalidValue
            return false
        }
        let date = now()
        let packageID = dayPackage?.isUsable(at: date) == true ? dayPackage?.id : nil
        let measurement = BrewDayMeasurement(
            id: makeID(),
            kind: kind,
            value: value,
            measuredAt: date,
            packageID: packageID
        )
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
            notice = APIError.unwrap(error)?.status == 403 ? .readOnly : .measurementFailed
            return false
        }
    }

    /// Sends the waiting writes in order. It stops at the first lost connection.
    func sendPending() async {
        guard !isSending else { return }
        isSending = true
        defer { isSending = false }
        while let write = pending.first {
            do {
                try await send(write)
            } catch {
                if BrewDayConnection.isOffline(error) { return }
                // The server refused the write; a repeat cannot succeed.
                if case .measurement = write { notice = .measurementFailed } else { notice = .stepFailed }
            }
            pending.removeFirst()
            local.savePending(pending, batchID: batchID)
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
