import ActivityKit
import SwiftUI
import WidgetKit

/// Lock Screen and Dynamic Island views of the brew-day Live Activity (concept `pane-bd`,
/// "KİLİT EKRANI · Live Activity"). The app sends every text; the views only lay it out.
struct BrewDayLiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: BrewDayActivityAttributes.self) { context in
            BrewDayLockScreenView(attributes: context.attributes, state: context.state)
                .activityBackgroundTint(nil)
                .widgetURL(context.attributes.deepLinkURL)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Text(context.state.stepName)
                        .font(.headline)
                        .lineLimit(1)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    BrewDayTimerText(state: context.state)
                        .font(.title3.monospacedDigit().weight(.semibold))
                        .foregroundStyle(BrewDayWidgetColor.amber)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    BrewDayNextAdditionText(attributes: context.attributes, state: context.state)
                        .font(.subheadline)
                }
            } compactLeading: {
                Image(systemName: "flame.fill")
                    .foregroundStyle(BrewDayWidgetColor.amber)
            } compactTrailing: {
                BrewDayTimerText(state: context.state)
                    .font(.caption.monospacedDigit())
                    .frame(maxWidth: 56)
                    .foregroundStyle(BrewDayWidgetColor.amber)
            } minimal: {
                Image(systemName: "flame.fill")
                    .foregroundStyle(BrewDayWidgetColor.amber)
            }
            .widgetURL(context.attributes.deepLinkURL)
        }
    }
}

enum BrewDayWidgetColor {
    /// Bright amber of the design system (`tint-fill`, #E8901F) for large areas.
    static let amber = Color(red: 232 / 255, green: 144 / 255, blue: 31 / 255)
}

/// Remaining time of the running step. It counts down by itself; a paused timer shows fixed text.
struct BrewDayTimerText: View {
    let state: BrewDayActivityAttributes.ContentState

    var body: some View {
        if let start = state.timerStart, let end = state.timerEnd, end > start {
            Text(timerInterval: start ... end, countsDown: true)
                .multilineTextAlignment(.trailing)
        } else if let paused = state.pausedText {
            Text(paused)
        } else {
            Text(state.stepPosition)
        }
    }
}

/// "Next: Cascade 30 g" with its own count down.
struct BrewDayNextAdditionText: View {
    let attributes: BrewDayActivityAttributes
    let state: BrewDayActivityAttributes.ContentState

    var body: some View {
        if let addition = state.nextAddition {
            HStack(spacing: 6) {
                Text("\(attributes.nextLabel): \(addition)")
                    .lineLimit(1)
                Spacer(minLength: 4)
                if let due = state.nextAdditionAt, state.timerEnd != nil, due > Date() {
                    Text(timerInterval: Date() ... due, countsDown: true)
                        .monospacedDigit()
                        .frame(maxWidth: 64)
                }
            }
        }
    }
}

struct BrewDayLockScreenView: View {
    let attributes: BrewDayActivityAttributes
    let state: BrewDayActivityAttributes.ContentState

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(state.stepName) · \(attributes.batchName)")
                        .font(.headline)
                        .lineLimit(1)
                    Text(state.stepPosition)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer(minLength: 8)
                BrewDayTimerText(state: state)
                    .font(.largeTitle.monospacedDigit().weight(.bold))
                    .foregroundStyle(BrewDayWidgetColor.amber)
                    .frame(maxWidth: 160, alignment: .trailing)
            }
            BrewDayNextAdditionText(attributes: attributes, state: state)
                .font(.subheadline)
        }
        .padding(16)
    }
}
