import SwiftUI

/// A link of the app URL scheme `gristora`. The brew-day Live Activity sends it.
enum DeepLink: Hashable, Identifiable, Sendable {
    /// `gristora://brew-day/<batch-id>`.
    case brewDay(batchID: String)

    var id: String {
        switch self {
        case .brewDay(let batchID): "brew-day/\(batchID)"
        }
    }

    /// Nil for every other URL, for example a universal link.
    init?(url: URL) {
        guard url.scheme?.lowercased() == "gristora", url.host()?.lowercased() == "brew-day" else { return nil }
        let parts = url.pathComponents.filter { $0 != "/" }
        guard parts.count == 1, UUID(uuidString: parts[0]) != nil else { return nil }
        self = .brewDay(batchID: parts[0])
    }
}

/// The brew day that is open now. A link to the same batch must not open it a second time.
@MainActor
enum BrewDayPresence {
    static var batchID: String? {
        didSet {
            if oldValue != nil, batchID == nil {
                NotificationCenter.default.post(name: didClose, object: nil)
            }
        }
    }

    /// Posted when a brew day closes, so that the "back to brew day" strip reads again.
    static let didClose = Notification.Name("gristora.brew_day.closed")

    static func isOpen(_ link: DeepLink) -> Bool {
        switch link {
        case .brewDay(let linked): linked == batchID
        }
    }
}

/// Opens the screen of a link full screen, as the batch detail does (`BrewDayEntry`).
struct DeepLinkCover: ViewModifier {
    let live: AppLive?
    @Binding var link: DeepLink?

    func body(content: Content) -> some View {
        content.fullScreenCover(item: $link) { opened in
            if let live {
                destination(opened, live: live)
            }
        }
    }

    private func destination(_ opened: DeepLink, live: AppLive) -> some View {
        switch opened {
        case .brewDay(let batchID):
            NavigationStack {
                BrewDayView(store: BrewDayEntry<EmptyView>.makeStore(live: live, batchID: batchID))
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(BrewDayText.close) { link = nil }
                                .accessibilityIdentifier("brew_day.close")
                        }
                    }
            }
            .onAppear { BrewDayPresence.batchID = batchID }
            .onDisappear { BrewDayPresence.batchID = nil }
        }
    }
}
