import SwiftUI

struct CustomerFormView: View {
    @State private var store: CustomerFormStore<CustomerDraft>
    private let customer: Customer?
    private let access: CustomerAccess

    @MainActor
    init(service: any CustomerService, customer: Customer?, access: CustomerAccess) {
        _store = State(initialValue: CustomerFormStore(service: service, customer: customer))
        self.customer = customer
        self.access = access
    }

    var body: some View {
        CustomerFormFrame(title: CustomerText.text(customer == nil ? "new_customer" : "edit"), store: store) {
            identity
            place
            terms
            contact
        }
    }

    private var identity: some View {
        Section {
            CustomerFieldRow(key: "code", value: $store.draft.code)
            CustomerFieldRow(key: "legal_name", value: $store.draft.legalName)
            CustomerFieldRow(key: "trade_name", value: $store.draft.tradeName)
            Picker(CustomerText.text("kind"), selection: $store.draft.kind) {
                ForEach(CustomerCodes.kinds, id: \.self) { code in
                    Text(CustomerText.code("kind", code)).tag(code)
                }
            }
            .disabled(customer != nil && !access.isOffice)
            Picker(CustomerText.text("status"), selection: $store.draft.status) {
                ForEach(CustomerCodes.statuses, id: \.self) { code in
                    Text(CustomerText.code("status", code)).tag(code)
                }
            }
            .disabled(customer?.status == "blocked" && !access.isOffice)
            if store.draft.status == "blocked" {
                CustomerFieldRow(key: "block_reason", value: $store.draft.blockReason)
            }
            CustomerFieldRow(key: "tax_number", value: $store.draft.taxNumber)
            CustomerFieldRow(key: "tax_office", value: $store.draft.taxOffice)
        }
    }

    private var place: some View {
        Section {
            CustomerFieldRow(key: "email", value: $store.draft.email, keyboard: .emailAddress)
            CustomerFieldRow(key: "phone", value: $store.draft.phone, keyboard: .phonePad)
            CustomerFieldRow(key: "address", value: $store.draft.address)
            CustomerFieldRow(key: "city", value: $store.draft.city)
            CustomerFieldRow(key: "country", value: $store.draft.country)
        }
    }

    private var terms: some View {
        Section {
            CustomerFieldRow(key: "payment_term_days", value: $store.draft.paymentTermDays, keyboard: .numberPad)
            CustomerFieldRow(key: "licence_no", value: $store.draft.licenceNo)
            CustomerDateRow(key: "licence_expires_on", value: $store.draft.licenceExpiresOn)
            CustomerFieldRow(key: "notes", value: $store.draft.notes)
        }
    }

    private var contact: some View {
        Section(CustomerText.text("contacts")) {
            CustomerFieldRow(key: "contact_name", value: $store.draft.contactName)
            CustomerFieldRow(key: "phone", value: $store.draft.contactPhone, keyboard: .phonePad)
            CustomerFieldRow(key: "email", value: $store.draft.contactEmail, keyboard: .emailAddress)
        }
    }
}

struct DeliveryPointFormView: View {
    @State private var store: CustomerFormStore<DeliveryPointDraft>
    private let isNew: Bool

    @MainActor
    init(service: any CustomerService, customerID: String, point: CustomerDeliveryPoint?) {
        _store = State(initialValue: CustomerFormStore(service: service, customerID: customerID, point: point))
        isNew = point == nil
    }

    var body: some View {
        CustomerFormFrame(title: CustomerText.text(isNew ? "add_point" : "edit_point"), store: store) {
            Section {
                CustomerFieldRow(key: "point_name", value: $store.draft.name)
                CustomerFieldRow(key: "address", value: $store.draft.address)
                CustomerFieldRow(key: "district", value: $store.draft.district)
                CustomerFieldRow(key: "city", value: $store.draft.city)
                CustomerFieldRow(key: "window_from", value: $store.draft.windowFrom, keyboard: .numbersAndPunctuation)
                CustomerFieldRow(key: "window_to", value: $store.draft.windowTo, keyboard: .numbersAndPunctuation)
                CustomerFieldRow(key: "entry_note", value: $store.draft.entryNote)
                Toggle(CustomerText.text("active"), isOn: $store.draft.active)
            }
        }
    }
}

/// A visit. A new one on the iPhone is a note of a done visit.
struct CustomerVisitFormView: View {
    @State private var store: CustomerFormStore<CustomerVisitDraft>
    private let isNew: Bool
    private let noteOnly: Bool

    @MainActor
    init(service: any CustomerService, customerID: String, visit: CustomerVisitRecord?, access: CustomerAccess) {
        noteOnly = access.isPhone
        isNew = visit == nil
        _store = State(initialValue: CustomerFormStore(
            service: service, customerID: customerID, visit: visit, noteOnly: access.isPhone
        ))
    }

    var body: some View {
        CustomerFormFrame(title: CustomerText.text(isNew ? "add_visit" : "edit_visit"), store: store) {
            Section {
                if !noteOnly { schedule }
                CustomerFieldRow(key: "note", value: $store.draft.note)
                CustomerFieldRow(key: "follow_up", value: $store.draft.followUp)
                if !store.draft.followUp.cleaned.isEmpty {
                    CustomerDateRow(key: "follow_up_on", value: $store.draft.followUpOn)
                    if !noteOnly {
                        Toggle(CustomerText.text("follow_up_done"), isOn: $store.draft.followUpDone)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var schedule: some View {
        Picker(CustomerText.text("status"), selection: $store.draft.status) {
            ForEach(CustomerCodes.visitStatuses, id: \.self) { code in
                Text(CustomerText.code("visit", code)).tag(code)
            }
        }
        CustomerDateRow(key: "planned_on", value: $store.draft.plannedOn)
    }
}
