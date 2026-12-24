import Foundation
import Observation

/// State of the iPad E35 screen (`pane-sub`). It reads `subscription_get` through the shared
/// subscription loader. The server decides the access level; the store keeps its values.
@MainActor
@Observable
final class IPadE35SubscriptionStore {
    private(set) var state = PhoneSubscriptionState.loading

    @ObservationIgnored private let loader: PhoneSubscriptionLoad

    init(loader: @escaping PhoneSubscriptionLoad) {
        self.loader = loader
    }

    func load() async {
        state = .loading
        state = await PhoneSubscriptionState.resolve(loader)
    }
}
