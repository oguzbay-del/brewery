@preconcurrency import ActivityKit
import Foundation

/// What the Live Activity of a batch shows. `nil` ends the activity.
struct BrewDayActivitySnapshot: Equatable, Sendable {
    let batchName: String
    let nextLabel: String
    let state: BrewDayActivityAttributes.ContentState
}

/// Starts, updates and ends the Live Activity of a batch. Each batch has its own activity, so two
/// brews on one day show two activities with the batch name (plan › Fermantasyon, Ev modu).
protocol BrewDayActivityShowing: Sendable {
    func show(_ snapshot: BrewDayActivitySnapshot?, batchID: String) async
    /// Ends the activities of every batch. Call it when the session ends.
    func endAll() async
}

/// Shows nothing (previews, tests).
struct NoBrewDayActivity: BrewDayActivityShowing {
    func show(_: BrewDayActivitySnapshot?, batchID _: String) async {}
    func endAll() async {}
}

struct LiveBrewDayActivity: BrewDayActivityShowing {
    func endAll() async {
        for activity in Activity<BrewDayActivityAttributes>.activities {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }

    func show(_ snapshot: BrewDayActivitySnapshot?, batchID: String) async {
        let current = Activity<BrewDayActivityAttributes>.activities.filter { $0.attributes.batchID == batchID }
        guard let snapshot else {
            for activity in current {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            return
        }
        let content = ActivityContent(state: snapshot.state, staleDate: nil)
        if let activity = current.first {
            await activity.update(content)
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let attributes = BrewDayActivityAttributes(
            batchID: batchID,
            batchName: snapshot.batchName,
            nextLabel: snapshot.nextLabel
        )
        _ = try? Activity.request(attributes: attributes, content: content, pushType: nil)
    }
}
