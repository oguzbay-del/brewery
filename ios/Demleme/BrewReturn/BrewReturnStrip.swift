import SwiftUI

/// E60: "Demlemeye dön" with the current step and the remaining time. It is empty while no brew
/// day runs. The brew day opens full screen, so the strip is never on the brew day itself.
struct BrewReturnStrip: View {
    let store: BrewReturnStore
    let open: (String) -> Void

    var body: some View {
        if let day = store.day {
            Button {
                open(day.batchID)
            } label: {
                label(day)
            }
            .buttonStyle(.gristoraPrimary)
            .padding(.horizontal, DemlemeMetric.space4)
            .padding(.vertical, DemlemeMetric.space2)
            .accessibilityIdentifier("shell.brew_return")
        }
    }

    private func label(_ day: RunningBrewDay) -> some View {
        HStack(spacing: DemlemeMetric.space2) {
            Image(systemName: "flame")
                .accessibilityHidden(true)
            VStack(alignment: .leading) {
                Text(Self.title(day))
                    .font(.subheadline.bold())
                Text(day.stepName)
                    .font(.footnote)
            }
            Spacer(minLength: DemlemeMetric.space2)
            if let clock = day.clock {
                timer(clock)
                    .font(.body.monospacedDigit())
            }
        }
        .frame(maxWidth: .infinity, minHeight: DemlemeMetric.controlHeight)
    }

    @ViewBuilder
    private func timer(_ clock: BrewDayClock) -> some View {
        let now = Date()
        if let endsAt = clock.endsAt, endsAt > now {
            Text(timerInterval: now ... endsAt, countsDown: true)
                .multilineTextAlignment(.trailing)
        } else if clock.isPaused, !clock.isOver {
            Text(BrewDayTimerMath.format(clock.remaining))
        } else {
            Text(UiText.text("brew_return.time_up"))
        }
    }

    static func title(_ day: RunningBrewDay, locale: KatalogLocale = .device) -> String {
        UiText.text(
            "brew_return.open_step",
            ["number": String(day.number), "total": String(day.total)],
            locale: locale
        )
    }
}

/// The strip above the bottom edge of a tab: on the iPhone, and on the iPad when the sidebar
/// is not visible (top tab bar or compact width). With a sidebar, its header shows the strip.
struct BrewReturnInset: ViewModifier {
    let store: BrewReturnStore
    let open: (String) -> Void

    @Environment(\.tabBarPlacement) private var placement

    static func showsInset(_ placement: TabBarPlacement?) -> Bool {
        placement != .sidebar
    }

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .bottom, spacing: 0) {
            if Self.showsInset(placement) {
                BrewReturnStrip(store: store, open: open)
            }
        }
    }
}

/// Reads the running brew day while the app is in the foreground, and again after a brew day
/// closes. It sends no request in the background.
struct BrewReturnPolling: ViewModifier {
    let live: AppLive?
    let store: BrewReturnStore
    let isEnabled: Bool

    @Environment(\.scenePhase) private var scenePhase
    @State private var closings = 0

    private struct Key: Equatable {
        let isActive: Bool
        let closings: Int
    }

    func body(content: Content) -> some View {
        content
            .task(id: Key(isActive: scenePhase == .active && isEnabled, closings: closings)) { await poll() }
            .onReceive(NotificationCenter.default.publisher(for: BrewDayPresence.didClose)) { _ in
                closings += 1
            }
    }

    private func poll() async {
        guard isEnabled, let live else {
            store.clear()
            return
        }
        guard scenePhase == .active else { return }
        let source = LiveBrewReturnSource(api: live.api, workspace: live.workspace)
        while !Task.isCancelled {
            await store.refresh(from: source)
            try? await Task.sleep(for: BrewReturnStore.pollInterval)
        }
    }
}
