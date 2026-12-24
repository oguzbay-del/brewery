import SwiftUI

/// Adds the "Open brew day" control under a batch detail. The brew day opens full screen on the
/// iPhone and the iPad, so the controls stay large and the screen stays on.
struct BrewDayEntry<Detail: View>: View {
    let live: AppLive
    let batchID: String
    @ViewBuilder let detail: () -> Detail
    @State private var isOpen = false

    var body: some View {
        detail()
            .safeAreaInset(edge: .bottom) {
                Button {
                    isOpen = true
                } label: {
                    Label(BrewDayText.open, systemImage: "flame")
                        .frame(maxWidth: .infinity, minHeight: DemlemeMetric.controlHeight)
                }
                .buttonStyle(.gristoraPrimary)
                .padding(DemlemeMetric.space4)
                .background(.bar)
                .accessibilityIdentifier("brew_day.open")
            }
            .fullScreenCover(isPresented: $isOpen) {
                NavigationStack {
                    BrewDayView(store: BrewDayEntry.makeStore(live: live, batchID: batchID))
                        .toolbar {
                            ToolbarItem(placement: .cancellationAction) {
                                Button(BrewDayText.close) { isOpen = false }
                                    .accessibilityIdentifier("brew_day.close")
                            }
                        }
                }
                .onAppear { BrewDayPresence.batchID = batchID }
                .onDisappear { BrewDayPresence.batchID = nil }
            }
    }

    static func makeStore(live: AppLive, batchID: String) -> BrewDayStore {
        BrewDayStore(
            batchID: batchID,
            service: LiveBrewDayService(api: live.api, workspace: live.workspace),
            local: FileBrewDayLocalStore(),
            alarms: LiveBrewDayAlarms(),
            activity: LiveBrewDayActivity()
        )
    }
}
