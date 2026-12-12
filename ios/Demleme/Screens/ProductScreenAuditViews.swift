import SwiftUI

struct AuditRecordScreen: View {
    // The audit route is not bound. The view starts in the unavailable phase
    // and never calls run, so no audit request is sent.
    @State private var store = ProductScreenStore<String>(phase: .unavailable)

    var body: some View {
        phaseContent
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .navigationTitle(ProductScreenCopy.title(.e42))
            .background(DemlemeColor.bg)
            .accessibilityIdentifier("screen.e42")
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .unavailable:
            ContentUnavailableView(
                ProductScreenCopy.blockedTitle(),
                systemImage: "clock.badge.questionmark",
                description: Text(ProductScreenCopy.notFound())
            )
            .accessibilityIdentifier("screen.e42.unavailable")
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case .ready:
            EmptyView()
        case .signInRequired, .permissionDenied, .notFound, .failed:
            ProductScreenFailureView(phase: store.phase) {}
        }
    }
}

#if DEBUG
#Preview("E42 · audit record unavailable · light") {
    NavigationStack {
        AuditRecordScreen()
    }
    .preferredColorScheme(.light)
}

#Preview("E42 · audit record unavailable · dark") {
    NavigationStack {
        AuditRecordScreen()
    }
    .preferredColorScheme(.dark)
}
#endif
