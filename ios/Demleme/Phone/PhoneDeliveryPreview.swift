#if DEBUG
import SwiftUI

@MainActor
struct PhoneDeliveryPreview: View {
    @State private var store: PhoneDeliveryStore

    init() {
        let route = PhoneDeliveryRoute(screen: .e27)
        let snapshot = PhoneDeliverySnapshot(
            route: route,
            rows: [
                PhoneDeliveryRow(
                    id: "profile-1",
                    title: "Classic Ale",
                    detail: "Three temperature steps",
                    value: "3"
                ),
            ]
        )
        _store = State(
            initialValue: PhoneDeliveryStore(
                service: FixturePhoneDeliveryService(snapshot: snapshot)
            )
        )
    }

    var body: some View {
        NavigationStack {
            PhoneDeliveryView(
                route: PhoneDeliveryRoute(screen: .e27),
                text: PhoneDeliveryText(
                    title: "Fermentation profiles",
                    emptyTitle: "No profiles",
                    emptyMessage: "The workspace has no profiles.",
                    searchPlaceholder: nil,
                    actionTitle: nil,
                    errorTitle: "Profiles could not be loaded",
                    retryTitle: "Try again"
                ),
                store: store
            )
        }
    }
}

#Preview {
    PhoneDeliveryPreview()
}
#endif
