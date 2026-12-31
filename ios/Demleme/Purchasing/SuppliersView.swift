import SwiftUI

/// E73 suppliers: list with search and status filter. The iPhone only reads (`canEdit` false);
/// this is a user interface rule, the server checks the permission.
struct SuppliersView: View {
    @State private var store: SupplierListStore
    @State private var showsForm = false
    let canEdit: Bool

    @MainActor
    init(service: any PurchasingService, canEdit: Bool) {
        _store = State(initialValue: SupplierListStore(service: service))
        self.canEdit = canEdit
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { suppliers in
            list(suppliers)
        }
        .navigationTitle(PurchasingText.text("title_suppliers"))
        .searchable(text: $store.search, prompt: PurchasingText.text("search"))
        .toolbar { listToolbar }
        .task(id: "\(store.status)|\(store.search)") { await store.load() }
        .sheet(isPresented: $showsForm, onDismiss: reload) {
            SupplierFormView(service: store.service, supplier: nil)
        }
        .accessibilityIdentifier("e73.suppliers")
    }

    @ViewBuilder
    private func list(_ suppliers: PurchasingList<PurchasingSupplier>) -> some View {
        if suppliers.items.isEmpty {
            StateView(kind: .empty, title: PurchasingText.text("empty_suppliers"))
        } else {
            List {
                ForEach(suppliers.items) { supplier in
                    NavigationLink {
                        SupplierDetailView(service: store.service, supplierID: supplier.id, canEdit: canEdit)
                    } label: {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(supplier.displayName)
                            Text("\(supplier.code) · \(PurchasingText.code("status", supplier.status))")
                                .font(.subheadline)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                    }
                }
                PurchasingMoreNotice(hasMore: suppliers.hasMore)
            }
            .refreshable { await store.load() }
        }
    }

    @ToolbarContentBuilder
    private var listToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Picker(PurchasingText.text("status"), selection: $store.status) {
                Text(PurchasingText.text("all")).tag("")
                ForEach(PurchasingSupplierStatus.all, id: \.self) { code in
                    Text(PurchasingText.code("status", code)).tag(code)
                }
            }
        }
        if canEdit {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    showsForm = true
                } label: {
                    Label(PurchasingText.text("new_supplier"), systemImage: "plus")
                }
                .accessibilityIdentifier("e73.new")
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}
