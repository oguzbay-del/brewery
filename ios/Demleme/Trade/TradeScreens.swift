import SwiftUI

/// Stage 1 on the iPad: purchase items, warehouses and finished products.
struct IPadTradeScreen: View {
    let service: any TradeMasterService
    let canEdit: Bool
    @State private var section: Entry? = .items

    private enum Entry: CaseIterable, Identifiable {
        case items, warehouses, products

        var id: Self { self }

        var title: String {
            switch self {
            case .items: TradeText.items
            case .warehouses: TradeText.warehouses
            case .products: TradeText.products
            }
        }
    }

    var body: some View {
        NavigationSplitView {
            List(Entry.allCases, selection: $section) { entry in
                Text(entry.title).tag(entry)
            }
            .navigationTitle(TradeText.title)
        } detail: {
            switch section {
            case .items: PurchaseItemsView(service: service, canEdit: canEdit)
            case .warehouses: WarehousesView(service: service, canEdit: canEdit)
            case .products: FinishedProductsView(service: service, canEdit: canEdit)
            case nil: StateView(kind: .empty, title: TradeText.select)
            }
        }
    }
}

/// Stage 1 on the iPhone: the finished products, read only.
struct PhoneTradeScreen: View {
    let service: any TradeMasterService

    var body: some View {
        NavigationStack {
            FinishedProductsView(service: service, canEdit: false)
        }
    }
}
