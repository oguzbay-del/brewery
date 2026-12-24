import Foundation
import Observation

/// The brew day that runs in the workspace (E60).
struct RunningBrewDay: Equatable, Sendable {
    let batchID: String
    let stepName: String
    /// 1-based place of the current step, and the number of steps ("4/7").
    let number: Int
    let total: Int
    /// Timer of the running step; `nil` without a timer.
    let clock: BrewDayClock?
}

/// Selects the step and the timer that the strip shows. It only moves the server values in time
/// (`BrewDayTimerMath`); it calculates nothing else.
enum BrewReturnRule {
    /// The running step, else the first pending step.
    static func currentStep(_ steps: [BrewDayStep]) -> BrewDayStep? {
        let ordered = steps.sorted { $0.position < $1.position }
        return ordered.first { $0.stepStatus == .running } ?? ordered.first { $0.stepStatus == .pending }
    }

    static func day(
        batchID: String,
        steps: [BrewDayStep],
        dayPackage: BrewDayPackage?,
        timer: BrewDayTimerState?,
        now: Date
    ) -> RunningBrewDay? {
        let ordered = steps.sorted { $0.position < $1.position }
        guard let step = currentStep(ordered), let index = ordered.firstIndex(of: step) else { return nil }
        return RunningBrewDay(
            batchID: batchID,
            stepName: step.name,
            number: index + 1,
            total: ordered.count,
            clock: clock(step: step, dayPackage: dayPackage, timer: timer, now: now)
        )
    }

    private static func clock(
        step: BrewDayStep,
        dayPackage: BrewDayPackage?,
        timer: BrewDayTimerState?,
        now: Date
    ) -> BrewDayClock? {
        guard step.stepStatus == .running, let start = step.actualStartAt,
              let minutes = dayPackage?.packageStep(for: step)?.durationMinutes,
              minutes > 0, minutes * 60 <= BrewDayTimerMath.maxTimerSeconds
        else { return nil }
        let state = timer?.stepID == step.id ? timer : nil
        return BrewDayTimerMath.clock(start: start, duration: minutes * 60, state: state, now: now)
    }
}

protocol BrewReturnSource: Sendable {
    /// `nil` when no brew day runs.
    func runningBrewDay(now: Date) async throws -> RunningBrewDay?
}

/// Batches in the brewing stage, their steps and the brew-day package from the server. Pause and
/// extra time come from the device copy of the brew day.
struct LiveBrewReturnSource: BrewReturnSource {
    /// Brewing batches that one read checks for a running step.
    static let batchLimit = 3
    /// Newest first, so that a new brew day is in the batches that are checked.
    static let batchFilters = BatchListFilters(stage: "brewing", sort: "-id")

    let api: APIClient
    let workspace: WorkspaceResolver

    func runningBrewDay(now: Date) async throws -> RunningBrewDay? {
        guard let workspaceID = try await workspace.workspaceID() else { return nil }
        let page = try await LiveRecipeBatchListService(api: api).batches(
            workspaceID: workspaceID,
            filters: Self.batchFilters,
            cursor: nil
        )
        let service = LiveBrewDayService(api: api, workspace: workspace)
        var waiting: (batchID: String, steps: [BrewDayStep])?
        for batch in page.items.filter({ $0.stage == "brewing" }).prefix(Self.batchLimit) {
            let steps = try await service.steps(batchID: batch.id)
            guard let step = BrewReturnRule.currentStep(steps) else { continue }
            let isRunning = step.stepStatus == .running
            if isRunning || waiting == nil { waiting = (batch.id, steps) }
            if isRunning { break }
        }
        guard let waiting else { return nil }
        let dayPackage = try? await service.latestPackage(batchID: waiting.batchID)
        return BrewReturnRule.day(
            batchID: waiting.batchID,
            steps: waiting.steps,
            dayPackage: dayPackage,
            timer: FileBrewDayLocalStore().timerState(batchID: waiting.batchID),
            now: now
        )
    }
}

/// State of the "back to brew day" strip. A failed read keeps the last answer.
@MainActor
@Observable
final class BrewReturnStore {
    /// A low rate: the countdown runs on the device and needs no request.
    static let pollInterval = Duration.seconds(60)

    private(set) var day: RunningBrewDay?
    /// Changes at each clear, so that a late answer for the previous user is not kept.
    @ObservationIgnored private var epoch = 0

    func refresh(from source: any BrewReturnSource, now: Date = Date()) async {
        let startEpoch = epoch
        do {
            let answer = try await source.runningBrewDay(now: now)
            if startEpoch == epoch { day = answer }
        } catch {
            // The strip is a shortcut; the screens show their own errors.
        }
    }

    func clear() {
        epoch += 1
        day = nil
    }
}
