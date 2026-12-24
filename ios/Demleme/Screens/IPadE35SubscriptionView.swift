import SwiftUI

/// E35 (`pane-sub`) on the iPad: the plan and status of the workspace subscription.
///
/// The rows are those of the iPhone settings section. There is no purchase or payment
/// control; billing is a later task.
struct IPadE35SubscriptionView: View {
    @State private var store: IPadE35SubscriptionStore

    init(load: @escaping PhoneSubscriptionLoad) {
        _store = State(initialValue: IPadE35SubscriptionStore(loader: load))
    }

    var body: some View {
        Form {
            Section {
                PhoneSubscriptionSection(state: store.state) {
                    Task { await store.load() }
                }
            }
        }
        .navigationTitle(UiText.text("subscription.title"))
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("screen.e35")
        .task { await store.load() }
    }
}
