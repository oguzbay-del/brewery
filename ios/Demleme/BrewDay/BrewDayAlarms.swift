import Foundation
import UserNotifications

/// One local alarm of the brew day: the end of the step timer or an addition.
struct BrewDayAlarm: Equatable, Sendable {
    let id: String
    let title: String
    let body: String
    let fireAt: Date
}

/// Schedules the brew-day alarms of a batch as local notifications, so that they come when the
/// app is in the background or the phone is locked.
protocol BrewDayAlarmScheduling: Sendable {
    /// Replaces every alarm of the batch with `alarms`. An empty list removes them.
    func replace(batchID: String, alarms: [BrewDayAlarm]) async
    /// Removes the alarms of every batch. Call it when the session ends.
    func removeAll() async
}

/// Schedules nothing (previews, and screens without alarms).
struct NoBrewDayAlarms: BrewDayAlarmScheduling {
    func replace(batchID _: String, alarms _: [BrewDayAlarm]) async {}
    func removeAll() async {}
}

struct LiveBrewDayAlarms: BrewDayAlarmScheduling {
    static let allPrefix = "brewday."
    static func prefix(_ batchID: String) -> String { "\(allPrefix)\(batchID)." }

    func removeAll() async {
        let center = UNUserNotificationCenter.current()
        let waiting = await center.pendingNotificationRequests()
            .map(\.identifier)
            .filter { $0.hasPrefix(Self.allPrefix) }
        center.removePendingNotificationRequests(withIdentifiers: waiting)
        let shown = await center.deliveredNotifications()
            .map(\.request.identifier)
            .filter { $0.hasPrefix(Self.allPrefix) }
        center.removeDeliveredNotifications(withIdentifiers: shown)
    }

    func replace(batchID: String, alarms: [BrewDayAlarm]) async {
        let center = UNUserNotificationCenter.current()
        let prefix = Self.prefix(batchID)
        let old = await center.pendingNotificationRequests()
            .map(\.identifier)
            .filter { $0.hasPrefix(prefix) }
        center.removePendingNotificationRequests(withIdentifiers: old)
        guard !alarms.isEmpty else { return }
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
        await BrewDayNotificationPresenter.install()
        for alarm in alarms {
            let content = UNMutableNotificationContent()
            content.title = alarm.title
            content.body = alarm.body
            content.sound = .default
            content.threadIdentifier = prefix
            let seconds = max(1, alarm.fireAt.timeIntervalSinceNow)
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
            let request = UNNotificationRequest(identifier: prefix + alarm.id, content: content, trigger: trigger)
            try? await center.add(request)
        }
    }
}

/// Shows a brew-day alarm as a banner with sound also while the app is open.
final class BrewDayNotificationPresenter: NSObject, UNUserNotificationCenterDelegate, Sendable {
    static let shared = BrewDayNotificationPresenter()

    /// Sets the presenter as the delegate when the app has no other delegate.
    @MainActor
    static func install() {
        let center = UNUserNotificationCenter.current()
        if center.delegate == nil { center.delegate = shared }
    }

    func userNotificationCenter(
        _: UNUserNotificationCenter,
        willPresent _: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}
