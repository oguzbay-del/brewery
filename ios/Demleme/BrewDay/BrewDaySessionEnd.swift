/// Removes what a brew day shows outside the app (alarms, Live Activity) when the session ends.
/// The device files stay: each user reads only the own files.
struct BrewDaySessionEnd: Sendable {
    var alarms: any BrewDayAlarmScheduling = LiveBrewDayAlarms()
    var activity: any BrewDayActivityShowing = LiveBrewDayActivity()

    func run() async {
        await alarms.removeAll()
        await activity.endAll()
    }
}
