import SwiftUI

struct DailyTankRoundScreen: View {
    @State private var store = ProductScreenStore<String>(phase: .unavailable)

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                phaseContent
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax)
        }
        .navigationTitle("Daily tank round")
        .background(DemlemeColor.bg)
        .accessibilityIdentifier("screen.e45")
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .unavailable:
            Callout(
                tone: .info,
                title: "Daily tank round",
                message: "The tank route is not available"
            )
            .accessibilityIdentifier("screen.e45.unavailable")
        default:
            ProgressView()
        }
    }
}

#Preview("E45 · unavailable") {
    NavigationStack {
        DailyTankRoundScreen()
    }
}
