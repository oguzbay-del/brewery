import Foundation

/// Pause and extra time of the running step. The server has no pause, so the device keeps it.
struct BrewDayTimerState: Equatable, Codable, Sendable {
    let stepID: String
    var pausedAt: Date?
    var pausedSeconds: TimeInterval = 0
    var extraSeconds: TimeInterval = 0
    /// Additions the user confirmed. The server has no record for one addition.
    var addedIDs: Set<String>?
}

/// The timer of the running step at one moment.
struct BrewDayClock: Equatable, Sendable {
    /// Planned length plus extra time.
    let total: TimeInterval
    let elapsed: TimeInterval
    let isPaused: Bool
    /// End time while the timer runs; `nil` while it is paused.
    let endsAt: Date?

    var remaining: TimeInterval { max(0, total - elapsed) }
    var isOver: Bool { elapsed >= total }
    var progress: Double { total > 0 ? min(1, max(0, elapsed / total)) : 0 }
}

/// An addition alarm of the running step, for example a hop addition in the boil.
struct BrewDayAddition: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let dueAt: Date
}

/// Timer arithmetic of the brew day. The server gives the lengths and the addition times in the
/// package; this only moves them in time for the actual start, pauses and extra minutes.
enum BrewDayTimerMath {
    /// A step longer than this has no timer on the brew-day screen (for example fermentation).
    static let maxTimerSeconds: TimeInterval = 24 * 3600

    /// Seconds of pause up to `now`, with a pause that is still running.
    static func pausedSeconds(_ state: BrewDayTimerState?, now: Date) -> TimeInterval {
        guard let state else { return 0 }
        let running = state.pausedAt.map { max(0, now.timeIntervalSince($0)) } ?? 0
        return state.pausedSeconds + running
    }

    static func clock(start: Date, duration: TimeInterval, state: BrewDayTimerState?, now: Date) -> BrewDayClock {
        let paused = pausedSeconds(state, now: now)
        let total = duration + (state?.extraSeconds ?? 0)
        let elapsed = max(0, now.timeIntervalSince(start) - paused)
        let isPaused = state?.pausedAt != nil
        let endsAt = isPaused ? nil : start.addingTimeInterval(total + paused)
        return BrewDayClock(total: total, elapsed: elapsed, isPaused: isPaused, endsAt: endsAt)
    }

    /// Addition alarms of a step: the server timers with no length. A pause moves them later.
    /// Extra minutes do not move them, because they extend the end of the step only.
    static func additions(
        stepID: String,
        start: Date,
        timers: [BrewDayTimer],
        state: BrewDayTimerState?,
        now: Date
    ) -> [BrewDayAddition] {
        let paused = pausedSeconds(state, now: now)
        return timers.enumerated().compactMap { index, timer in
            guard timer.durationSeconds <= 0 else { return nil }
            return BrewDayAddition(
                id: "\(stepID).\(index)",
                label: timer.label,
                dueAt: start.addingTimeInterval(timer.atMinute * 60 + paused)
            )
        }
        .sorted { $0.dueAt < $1.dueAt }
    }

    /// "47:12", or "1:05:00" for an hour or more.
    static func format(_ seconds: TimeInterval) -> String {
        let total = Int(seconds.rounded(.up))
        let hours = total / 3600
        let minutes = (total % 3600) / 60
        let rest = total % 60
        if hours > 0 {
            return String(format: "%d:%02d:%02d", hours, minutes, rest)
        }
        return String(format: "%02d:%02d", minutes, rest)
    }
}
