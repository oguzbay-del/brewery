import ActivityKit
import Foundation

/// Live Activity of a brew day: the running step and the next addition on the Lock Screen and in
/// the Dynamic Island. The app and the widget extension both compile this file. The app sends all
/// text already in the user's language, so the extension needs no text catalog.
struct BrewDayActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable, Sendable {
        var stepName: String
        /// Place of the step, for example "4/7".
        var stepPosition: String
        /// Start and end of the running timer. Both are `nil` when the step has no timer or is paused.
        var timerStart: Date?
        var timerEnd: Date?
        /// Remaining time text while the timer is paused.
        var pausedText: String?
        var nextAddition: String?
        var nextAdditionAt: Date?
    }

    var batchID: String
    var batchName: String
    /// "Next" in the user's language.
    var nextLabel: String

    /// A tap on the activity opens the brew day of this batch (`DeepLink`).
    var deepLinkURL: URL? {
        URL(string: "gristora://brew-day/\(batchID)")
    }
}
