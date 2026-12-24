import Network
import Observation
import SwiftUI

/// The network path of the device. It makes no request of its own.
@MainActor
@Observable
final class ConnectivityMonitor {
    private(set) var isOffline = false

    @ObservationIgnored private var monitor: NWPathMonitor?

    /// Reads the current path and follows its changes. A second call starts again.
    func start() {
        stop()
        let monitor = NWPathMonitor()
        monitor.pathUpdateHandler = { [weak self] path in
            let status = path.status
            Task { @MainActor [weak self] in self?.update(status) }
        }
        monitor.start(queue: DispatchQueue(label: "gristora.connectivity"))
        self.monitor = monitor
    }

    func stop() {
        monitor?.cancel()
        monitor = nil
    }

    /// Only a path that cannot reach a network is offline.
    func update(_ status: NWPath.Status) {
        isOffline = status == .unsatisfied
    }
}

/// E34: covers a live screen with the offline state while the device has no network.
///
/// The screen stays mounted, so its drafts are still there when the network comes back.
/// Do not use it on a screen that works offline (the local brew day).
private struct OfflineAwareModifier: ViewModifier {
    let isEnabled: Bool

    @State private var monitor = ConnectivityMonitor()

    func body(content: Content) -> some View {
        content
            .opacity(monitor.isOffline ? 0 : 1)
            .accessibilityHidden(monitor.isOffline)
            .overlay {
                if monitor.isOffline {
                    OfflineStateView(
                        title: UiText.text("offline.title"),
                        message: UiText.text("offline.message"),
                        actionTitle: UiText.text("ipad_route.retry"),
                        action: { monitor.start() }
                    )
                }
            }
            .task {
                if isEnabled { monitor.start() }
            }
            .onDisappear { monitor.stop() }
    }
}

extension View {
    /// Shows `OfflineStateView` over a live screen while there is no network (E34).
    func offlineAware(enabled: Bool = true) -> some View {
        modifier(OfflineAwareModifier(isEnabled: enabled))
    }
}
