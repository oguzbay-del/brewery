import SwiftUI

/// E65 customers: list with search and status filter.
struct CustomersView: View {
    @State private var store: CustomerListStore
    @State private var access: CustomerAccess
    @State private var showsForm = false
    private let isPhone: Bool
    private let permissions: @Sendable () async -> Set<String>

    @MainActor
    init(
        service: any CustomerService,
        isPhone: Bool = false,
        permissions: @escaping @Sendable () async -> Set<String>
    ) {
        _store = State(initialValue: CustomerListStore(service: service))
        _access = State(initialValue: CustomerAccess(permissions: [], isPhone: isPhone))
        self.isPhone = isPhone
        self.permissions = permissions
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { customers in
            list(customers)
        }
        .navigationTitle(CustomerText.text("title"))
        .searchable(text: $store.search, prompt: CustomerText.text("search"))
        .toolbar { listToolbar }
        .task { access = CustomerAccess(permissions: await permissions(), isPhone: isPhone) }
        .task(id: "\(store.status)|\(store.search)") { await store.load() }
        .sheet(isPresented: $showsForm, onDismiss: reload) {
            CustomerFormView(service: store.service, customer: nil, access: access)
        }
        .accessibilityIdentifier("e65.customers")
    }

    @ViewBuilder
    private func list(_ customers: [Customer]) -> some View {
        if customers.isEmpty {
            StateView(kind: .empty, title: CustomerText.text("empty"))
        } else {
            List(customers) { customer in
                NavigationLink {
                    CustomerDetailView(service: store.service, customerID: customer.id, access: access)
                } label: {
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(customer.displayName)
                        Text("\(customer.code) · \(CustomerText.code("status", customer.status))")
                            .font(.subheadline)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                }
            }
            .refreshable { await store.load() }
        }
    }

    @ToolbarContentBuilder
    private var listToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Picker(CustomerText.text("status"), selection: $store.status) {
                Text(CustomerText.text("all")).tag("")
                ForEach(CustomerCodes.statuses, id: \.self) { code in
                    Text(CustomerText.code("status", code)).tag(code)
                }
            }
        }
        if access.canEdit {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    showsForm = true
                } label: {
                    Label(CustomerText.text("new_customer"), systemImage: "plus")
                }
                .accessibilityIdentifier("e65.new")
            }
        }
    }

    private func reload() {
        Task { await store.load() }
    }
}
