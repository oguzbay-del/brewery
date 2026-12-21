import SwiftUI

/// The iPhone screens that are not tabs (plan › iPhone kapsamı): read-only recipe sub-screens,
/// the ingredient library, the calendar list, search and the account. Each row opens a screen
/// with its live service. Design, planning and management screens stay on the iPad and the web.
struct PhoneMoreView: View {
    let live: AppLive

    var body: some View {
        List {
            Section(PhoneMoreText.text("section_recipe")) {
                link(.e13, systemImage: "thermometer.medium") {
                    PhoneE13CompactView(provider: LivePhoneE13Provider(client: live.api))
                }
                link(.e17, systemImage: "leaf") {
                    PhoneE17CompactView(loader: LivePhoneE17Loader(api: live.api, workspace: live.workspace))
                }
                link(.e27, systemImage: "chart.xyaxis.line") { delivery(.e27) }
                link(.e33, systemImage: "wineglass") { delivery(.e33) }
            }
            Section(PhoneMoreText.text("section_plan")) {
                link(.e32, systemImage: "calendar") {
                    delivery(.e32, request: PhoneMoreText.calendarRequest(from: Date()))
                }
                link(.e36, systemImage: "magnifyingglass") { delivery(.e36) }
            }
            Section(PhoneMoreText.text("section_account")) {
                link(.e48, systemImage: "person.crop.circle") {
                    PhoneE48CompactView(makeClient: { live.api })
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(PhoneMoreText.text("title"))
        .accessibilityIdentifier("phone.more.screen")
    }

    private func link<Destination: View>(
        _ screen: PhoneMoreScreen,
        systemImage: String,
        @ViewBuilder destination: @escaping () -> Destination
    ) -> some View {
        NavigationLink {
            destination()
        } label: {
            Label(PhoneMoreText.title(screen), systemImage: systemImage)
        }
        .accessibilityIdentifier("phone.more.\(screen.rawValue)")
    }

    private func delivery(
        _ screen: PhoneDeliveryScreen,
        request: PhoneDeliveryRequest = PhoneDeliveryRequest()
    ) -> some View {
        PhoneDeliveryDestination(
            screen: screen,
            request: request,
            service: LivePhoneDeliveryService(api: live.api, workspace: live.workspace)
        )
    }
}

/// The screen keys that the iPhone "More" list opens.
enum PhoneMoreScreen: String, CaseIterable, Sendable {
    case e13
    case e17
    case e27
    case e32
    case e33
    case e36
    case e48
}

/// One delivery screen (E27, E32, E33, E36) with its own store. Read-only screens show no action.
struct PhoneDeliveryDestination: View {
    let screen: PhoneDeliveryScreen
    let request: PhoneDeliveryRequest
    @State private var store: PhoneDeliveryStore

    init(screen: PhoneDeliveryScreen, request: PhoneDeliveryRequest, service: any PhoneDeliveryService) {
        self.screen = screen
        self.request = request
        _store = State(initialValue: PhoneDeliveryStore(service: service))
    }

    var body: some View {
        PhoneDeliveryView(
            route: PhoneDeliveryRoute(screen: screen),
            text: PhoneMoreText.deliveryText(screen),
            store: store,
            request: request
        )
    }
}
