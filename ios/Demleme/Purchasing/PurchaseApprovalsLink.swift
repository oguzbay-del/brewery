import SwiftUI

/// The approval box of the purchase orders, from the approval screen (E20). A Business workspace
/// only; the server checks the permission.
private struct PurchaseApprovalsLink: ViewModifier {
    let api: APIClient
    let workspace: WorkspaceResolver
    @State private var isBusiness = false

    func body(content: Content) -> some View {
        content
            .toolbar {
                if isBusiness {
                    ToolbarItem(placement: .topBarTrailing) {
                        NavigationLink {
                            PurchaseOrdersView(
                                service: LivePurchasingService(api: api, workspace: workspace),
                                canEdit: false,
                                isApprovalBox: true
                            )
                        } label: {
                            Label(PurchasingText.text("approvals"), systemImage: "cart.badge.questionmark")
                                .labelStyle(.titleAndIcon)
                        }
                        .accessibilityIdentifier("e20.purchase_approvals")
                    }
                }
            }
            .task { isBusiness = (try? await workspace.context())?.mode == "business" }
    }
}

extension View {
    func purchaseApprovalsLink(api: APIClient, workspace: WorkspaceResolver) -> some View {
        modifier(PurchaseApprovalsLink(api: api, workspace: workspace))
    }
}
