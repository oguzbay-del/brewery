import SwiftUI

/// E35 (`pane-sub`) on the iPad: the plan and status of the workspace subscription.
///
/// The sections are those of the iPhone settings screen.
struct IPadE35SubscriptionView: View {
    @State private var store: SubscriptionStore

    init(store: SubscriptionStore) {
        _store = State(initialValue: store)
    }

    var body: some View {
        Form {
            SubscriptionSections(store: store)
        }
        .navigationTitle(UiText.text("subscription.title"))
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("screen.e35")
        .modifier(SubscriptionLifecycle(store: store))
    }
}
