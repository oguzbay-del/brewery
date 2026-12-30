import SwiftUI

/// Ring timer of the running step and the next addition card. It redraws once a second.
struct BrewDayTimerPanel: View {
    let store: BrewDayStore
    let large: Bool

    @ScaledMetric(relativeTo: .largeTitle) private var compactRing: CGFloat = 180
    @ScaledMetric(relativeTo: .largeTitle) private var largeRing: CGFloat = 240

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                if let reading = store.clock(at: context.date) {
                    ring(reading)
                        .frame(maxWidth: .infinity)
                }
                if let addition = store.nextAddition(at: context.date) {
                    additionCard(addition, now: context.date)
                }
            }
        }
    }

    private var ringSize: CGFloat { large ? largeRing : compactRing }

    private func ring(_ reading: BrewDayClock) -> some View {
        ZStack {
            Circle()
                .stroke(DemlemeColor.fill2, lineWidth: 14)
            Circle()
                .trim(from: 0, to: reading.progress)
                .stroke(DemlemeColor.tintFill, style: StrokeStyle(lineWidth: 14, lineCap: .round))
                .rotationEffect(.degrees(-90))
            VStack(spacing: DemlemeMetric.space1) {
                Text(BrewDayTimerMath.format(reading.remaining))
                    .font(.system(.largeTitle, design: .rounded, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(reading.isOver ? DemlemeColor.red : DemlemeColor.label)
                    .minimumScaleFactor(0.5)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                Text(reading.isPaused ? BrewDayText.paused : BrewDayText.ofTotal(reading.total))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(DemlemeMetric.space4)
        }
        .frame(minWidth: ringSize, minHeight: ringSize)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(BrewDayTimerMath.format(reading.remaining)) \(BrewDayText.remaining)")
        .accessibilityValue(reading.isPaused ? BrewDayText.paused : "")
        .accessibilityIdentifier("brew_day.timer")
    }

    private func additionCard(_ addition: BrewDayAddition, now: Date) -> some View {
        let wait = addition.dueAt.timeIntervalSince(now)
        return HStack(spacing: DemlemeMetric.space3) {
            Image(systemName: "bell.fill")
                .foregroundStyle(DemlemeColor.tintInk)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(BrewDayText.nextAddition)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(DemlemeColor.tintInk)
                Text(addition.label)
                    .font(large ? .title3.weight(.semibold) : .headline)
                    .foregroundStyle(DemlemeColor.tintInk)
                Text(wait > 0 ? BrewDayText.dueIn(wait) : BrewDayText.addNow)
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(DemlemeColor.tintInk)
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: 0)
            Button {
                Task { await store.markAdded(addition) }
            } label: {
                Text(BrewDayText.added)
                    .frame(minHeight: large ? DemlemeMetric.controlHeight * 1.5 : DemlemeMetric.controlHeight)
            }
            .buttonStyle(.gristoraSecondary)
            .accessibilityIdentifier("brew_day.addition_added")
        }
        .padding(DemlemeMetric.space3)
        .background(DemlemeColor.tintFill, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("brew_day.next_addition")
    }
}

/// Pause, resume and one more minute for the running step timer.
struct BrewDayTimerControls: View {
    let store: BrewDayStore
    let controlHeight: CGFloat

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            if let reading = store.clock(at: context.date) {
                HStack(spacing: DemlemeMetric.space3) {
                    Button {
                        Task {
                            if reading.isPaused {
                                await store.resume()
                            } else {
                                await store.pause()
                            }
                        }
                    } label: {
                        Label(
                            reading.isPaused ? BrewDayText.resume : BrewDayText.pause,
                            systemImage: reading.isPaused ? "play.fill" : "pause.fill"
                        )
                        .frame(maxWidth: .infinity, minHeight: controlHeight)
                    }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("brew_day.pause")
                    Button {
                        Task { await store.addMinute() }
                    } label: {
                        Text(BrewDayText.addMinute).frame(maxWidth: .infinity, minHeight: controlHeight)
                    }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("brew_day.add_minute")
                }
            }
        }
    }
}
