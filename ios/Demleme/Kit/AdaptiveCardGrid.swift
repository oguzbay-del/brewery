import SwiftUI

struct AdaptiveCardGrid<Content: View>: View {
    private let minimumCardWidth: CGFloat
    private let content: Content

    init(
        minimumCardWidth: CGFloat = 240,
        @ViewBuilder content: () -> Content
    ) {
        self.minimumCardWidth = minimumCardWidth
        self.content = content()
    }

    var body: some View {
        LazyVGrid(
            columns: [GridItem(.adaptive(minimum: minimumCardWidth, maximum: 420), spacing: DemlemeMetric.space4)],
            alignment: .leading,
            spacing: DemlemeMetric.space4
        ) {
            content
        }
        .padding(DemlemeMetric.space4)
    }
}

struct ResponsivePage<Content: View>: View {
    private let content: Content

    init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    var body: some View {
        ScrollView {
            content
                .frame(maxWidth: DemlemeMetric.contentMax, alignment: .topLeading)
                .frame(maxWidth: .infinity)
        }
        .contentMargins(.horizontal, DemlemeMetric.space4, for: .scrollContent)
        .background(DemlemeColor.bg)
    }
}
