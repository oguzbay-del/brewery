import SwiftUI

/// Stage 1 on the iPad: the cards of purchase items, warehouses and finished products (E08,
/// business settings). The permission codes only show or hide the edit controls; the server
/// checks each request.
struct IPadTradeScreen: View {
    let service: any TradeCardsService
    let permissions: @Sendable () async -> Set<String>
    @State private var granted: Set<String> = []

    /// Explicit, because the private state makes the memberwise initializer private.
    init(service: any TradeCardsService, permissions: @escaping @Sendable () async -> Set<String>) {
        self.service = service
        self.permissions = permissions
    }

    var body: some View {
        List {
            NavigationLink(TradeText.items) {
                PurchaseItemsView(service: service, canEdit: granted.contains("purchasing.manage"))
            }
            .accessibilityIdentifier("trade.items")
            NavigationLink(TradeText.warehouses) {
                WarehousesView(service: service, canEdit: granted.contains("warehouse.manage"))
            }
            .accessibilityIdentifier("trade.warehouses")
            NavigationLink(TradeText.products) {
                FinishedProductsView(service: service, canEdit: granted.contains("packaging.manage"))
            }
            .accessibilityIdentifier("trade.products")
        }
        .navigationTitle(TradeText.title)
        .task { granted = await permissions() }
    }
}

/// Stage 1 on the iPhone: the finished product cards and the finished stock (E68), read only, and
/// the customers (E65), where the user can add a visit note.
struct PhoneTradeSection: View {
    let live: AppLive

    var body: some View {
        Section(TradeText.title) {
            NavigationLink {
                FinishedProductsView(
                    service: LiveTradeCardsService(api: live.api, workspace: live.workspace),
                    canEdit: false
                )
            } label: {
                Label(TradeText.products, systemImage: "shippingbox.circle")
            }
            .accessibilityIdentifier("phone.more.trade_products")
            NavigationLink {
                FinishedStockView(service: LiveFinishedStockService(api: live.api, workspace: live.workspace))
            } label: {
                Label(FinishedStockText.title, systemImage: "shippingbox")
            }
            .accessibilityIdentifier("phone.more.e68")
            NavigationLink {
                CustomersView(
                    service: LiveCustomerService(api: live.api, workspace: live.workspace),
                    isPhone: true
                ) { [workspace = live.workspace] in
                    (try? await workspace.context())?.permissions ?? []
                }
            } label: {
                Label(CustomerText.text("title"), systemImage: "person.2")
            }
            .accessibilityIdentifier("phone.more.e65")
        }
    }
}
