import Foundation
import Observation

/// State of the subscription section (E35, `pane-sub`). It reads `subscription_get` through the shared
/// subscription loader. The server decides the access level; the store keeps its values.
@MainActor
@Observable
final class IPadE35SubscriptionStore {
    private(set) var state = PhoneSubscriptionState.loading

    @ObservationIgnored private let loader: PhoneSubscriptionLoad
    /// The number of the newest load. An older load does not replace the result of a newer load.
    @ObservationIgnored private var loadToken = 0

    init(loader: @escaping PhoneSubscriptionLoad) {
        self.loader = loader
    }

    func load() async {
        state = .loading
        await refresh()
    }

    /// Reads the values again. The old values stay on screen while it reads.
    func refresh() async {
        loadToken += 1
        let token = loadToken
        let next = await PhoneSubscriptionState.resolve(loader)
        guard token == loadToken else { return }
        state = next
    }
}
