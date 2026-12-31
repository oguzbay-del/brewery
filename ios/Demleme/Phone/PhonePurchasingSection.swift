import SwiftUI

/// Purchasing on the iPhone (scope v2 2.14 f): suppliers and purchase orders to read, and the
/// approval box. New and changed records stay on the iPad and the web.
struct PhonePurchasingSection: View {
    let live: AppLive

    private var service: any PurchasingService {
        LivePurchasingService(api: live.api, workspace: live.workspace)
    }

    var body: some View {
        Section(PurchasingText.text("section")) {
            NavigationLink {
                SuppliersView(service: service, canEdit: false)
            } label: {
                Label(PurchasingText.text("title_suppliers"), systemImage: "truck.box")
            }
            .accessibilityIdentifier("phone.more.e73")
            NavigationLink {
                PurchaseOrdersView(service: service, canEdit: false)
            } label: {
                Label(PurchasingText.text("title_orders"), systemImage: "cart")
            }
            .accessibilityIdentifier("phone.more.e75")
            NavigationLink {
                ExpectedDeliveriesView(service: LiveGoodsReceiptService(api: live.api, workspace: live.workspace))
            } label: {
                Label(ReceivingText.title, systemImage: "truck.box.badge.clock")
            }
            .accessibilityIdentifier("phone.more.e76")
            NavigationLink {
                PurchaseOrdersView(service: service, canEdit: false, isApprovalBox: true)
            } label: {
                Label(PurchasingText.text("approvals"), systemImage: "checkmark.seal")
            }
            .accessibilityIdentifier("phone.more.purchase_approvals")
        }
    }
}
