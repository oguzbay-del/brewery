import SwiftUI

private enum CustomerSheet: Identifiable {
    case edit
    case point(CustomerDeliveryPoint?)
    case visit(CustomerVisitRecord?)

    var id: String {
        switch self {
        case .edit: "edit"
        case let .point(point): "point.\(point?.id ?? "new")"
        case let .visit(visit): "visit.\(visit?.id ?? "new")"
        }
    }
}

struct CustomerDetailView: View {
    @State private var store: CustomerDetailStore
    @State private var sheet: CustomerSheet?
    let access: CustomerAccess

    @MainActor
    init(service: any CustomerService, customerID: String, access: CustomerAccess) {
        _store = State(initialValue: CustomerDetailStore(service: service, customerID: customerID))
        self.access = access
    }

    var body: some View {
        PurchasingStateView(phase: store.phase, retry: reload) { card in
            List {
                if store.isStale {
                    Label(CustomerText.text("stale"), systemImage: "exclamationmark.triangle")
                }
                information(card.customer)
                contacts(card.customer)
                points(card.points)
                if access.seesPersonal { visits(card.visits) }
                if access.canSeePrices { prices(card.prices) }
            }
            .refreshable { await store.load(access: access) }
            .navigationTitle(card.customer.displayName)
            .toolbar {
                if access.canEdit {
                    Button(CustomerText.text("edit")) { sheet = .edit }
                        .accessibilityIdentifier("e65.edit")
                }
            }
            .sheet(item: $sheet, onDismiss: reload) { item in
                form(item, customer: card.customer)
            }
        }
        // The permissions can arrive after the first read: the closed parts are then read.
        .task(id: access) { await store.load(access: access) }
    }

    @ViewBuilder
    private func form(_ item: CustomerSheet, customer: Customer) -> some View {
        switch item {
        case .edit:
            CustomerFormView(service: store.service, customer: customer, access: access)
        case let .point(point):
            DeliveryPointFormView(service: store.service, customerID: customer.id, point: point)
        case let .visit(visit):
            CustomerVisitFormView(service: store.service, customerID: customer.id, visit: visit, access: access)
        }
    }

    private func information(_ customer: Customer) -> some View {
        Section {
            CustomerRow(key: "code", value: customer.code)
            CustomerRow(key: "legal_name", value: customer.legalName)
            CustomerRow(key: "kind", value: CustomerText.code("kind", customer.kind))
            CustomerRow(key: "status", value: CustomerText.code("status", customer.status))
            CustomerRow(key: "block_reason", value: customer.blockReason)
            CustomerRow(key: "tax_number", value: customer.taxNumber)
            CustomerRow(key: "tax_office", value: customer.taxOffice)
            CustomerRow(key: "email", value: customer.email)
            CustomerRow(key: "phone", value: customer.phone)
            CustomerRow(key: "address", value: customer.address)
            CustomerRow(key: "city", value: customer.city)
            CustomerRow(key: "country", value: customer.country)
            CustomerRow(key: "payment_term_days", value: String(customer.paymentTermDays))
            CustomerRow(key: "licence_no", value: customer.alcoholLicenceNo)
            CustomerRow(
                key: "licence_expires_on",
                value: customer.alcoholLicenceExpiresOn.map { PurchasingFormat.day($0) }
            )
            CustomerRow(key: "notes", value: customer.notes)
        }
    }

    @ViewBuilder
    private func contacts(_ customer: Customer) -> some View {
        if !customer.contacts.isEmpty {
            Section(CustomerText.text("contacts")) {
                ForEach(Array(customer.contacts.enumerated()), id: \.offset) { _, contact in
                    CustomerLines(
                        title: contact.fullName,
                        detail: [contact.title, contact.phone, contact.email]
                    )
                }
            }
        }
    }

    private func points(_ points: [CustomerDeliveryPoint]?) -> some View {
        Section(CustomerText.text("points")) {
            if let points {
                ForEach(points) { point in
                    row(edit: access.canEdit ? .point(point) : nil) {
                        CustomerLines(
                            title: point.name,
                            detail: [
                                point.address, point.district, point.city, hours(point), point.entryNote,
                                point.active ? nil : CustomerText.text("inactive"),
                            ]
                        )
                    }
                }
            } else {
                Text(CustomerText.text("part_unavailable"))
            }
            if access.canEdit {
                Button(CustomerText.text("add_point")) { sheet = .point(nil) }
                    .accessibilityIdentifier("e65.add_point")
            }
        }
    }

    private func visits(_ visits: [CustomerVisitRecord]?) -> some View {
        Section(CustomerText.text("visits")) {
            if let visits {
                ForEach(visits) { visit in
                    row(edit: access.canEdit ? .visit(visit) : nil) {
                        CustomerLines(
                            title: heading(visit),
                            detail: [visit.note, task(visit)]
                        )
                    }
                }
            } else {
                Text(CustomerText.text("part_unavailable"))
            }
            if access.canAddVisit {
                Button(CustomerText.text("add_visit")) { sheet = .visit(nil) }
                    .accessibilityIdentifier("e65.add_visit")
            }
        }
    }

    private func prices(_ prices: [CustomerProductPrice]?) -> some View {
        Section(CustomerText.text("prices")) {
            if let prices {
                ForEach(prices) { price in
                    LabeledContent(price.productName, value: PurchasingFormat.money(price.unitPrice, price.currency))
                }
            } else {
                Text(CustomerText.text("part_unavailable"))
            }
        }
    }

    @ViewBuilder
    private func row(edit: CustomerSheet?, @ViewBuilder label: () -> some View) -> some View {
        if let edit {
            Button {
                sheet = edit
            } label: {
                label()
            }
        } else {
            label()
        }
    }

    private func hours(_ point: CustomerDeliveryPoint) -> String? {
        guard let from = point.windowFrom, let to = point.windowTo else { return nil }
        return "\(from)–\(to)"
    }

    private func heading(_ visit: CustomerVisitRecord) -> String {
        "\(PurchasingFormat.day(visit.day())) · \(CustomerText.code("visit", visit.status))"
    }

    private func task(_ visit: CustomerVisitRecord) -> String? {
        guard let followUp = visit.followUp else { return nil }
        let due = visit.followUpOn.map { PurchasingFormat.day($0) }
        let done = visit.followUpDone ? CustomerText.text("follow_up_done") : nil
        return [CustomerText.text("follow_up"), followUp, due, done].compactMap { $0 }.joined(separator: " · ")
    }

    private func reload() {
        Task { await store.load(access: access) }
    }
}
