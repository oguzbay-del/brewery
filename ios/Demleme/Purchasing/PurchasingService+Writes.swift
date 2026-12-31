import Foundation

extension LivePurchasingService {
    private func ifMatch(_ version: Int) -> String { "\"\(version)\"" }

    func createSupplier(_ draft: PurchasingSupplierDraft) async throws {
        let id = try await workspaceID()
        let body = Components.Schemas.NewSupplier(
            address: draft.address.nonEmpty,
            city: draft.city.nonEmpty,
            code: draft.code.cleaned,
            contacts: draft.contacts.map {
                Components.Schemas.SupplierContact(
                    email: $0.email,
                    full_name: $0.fullName,
                    is_primary: $0.isPrimary,
                    phone: $0.phone,
                    title: $0.title
                )
            },
            country: draft.country.nonEmpty,
            currency: draft.currency.cleaned.uppercased(),
            email: draft.email.nonEmpty,
            legal_name: draft.legalName.cleaned,
            notes: draft.notes.nonEmpty,
            payment_term_days: Int32(draft.paymentTermDays.cleaned),
            phone: draft.phone.nonEmpty,
            status: draft.status,
            tax_number: draft.taxNumber.nonEmpty,
            tax_office: draft.taxOffice.nonEmpty,
            trade_name: draft.tradeName.nonEmpty,
            website: draft.website.nonEmpty
        )
        let signature = try RetryKeys.Signature(operation: "supplier_create", workspaceID: id, body: body)
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.supplier_create(
                    .init(path: .init(workspace_id: id), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func updateSupplier(id supplierID: String, version: Int, draft: PurchasingSupplierDraft) async throws {
        let id = try await workspaceID()
        let contacts: [[String: Any]] = draft.contacts.map { contact in
            var value: [String: Any] = ["full_name": contact.fullName]
            if let title = contact.title { value["title"] = title }
            if let email = contact.email { value["email"] = email }
            if let phone = contact.phone { value["phone"] = phone }
            if let primary = contact.isPrimary { value["is_primary"] = primary }
            return value
        }
        var patch: [String: Any] = [
            "code": draft.code.cleaned,
            "legal_name": draft.legalName.cleaned,
            "currency": draft.currency.cleaned.uppercased(),
            "status": draft.status,
            "contacts": contacts,
        ]
        // An explicit `null` clears the field.
        let optional = [
            "trade_name": draft.tradeName, "tax_number": draft.taxNumber, "tax_office": draft.taxOffice,
            "email": draft.email, "phone": draft.phone, "website": draft.website,
            "address": draft.address, "city": draft.city, "country": draft.country, "notes": draft.notes,
        ]
        for (name, value) in optional {
            patch[name] = value.nonEmpty.map { $0 as Any } ?? NSNull()
        }
        if let days = Int(draft.paymentTermDays.cleaned) { patch["payment_term_days"] = days }
        let data = try JSONSerialization.data(withJSONObject: patch)
        let api = api
        try await APIClient.withBody(data, ifMatch: ifMatch(version)) {
            let output = try await api.client.supplier_update(
                .init(
                    path: .init(workspace_id: id, id: supplierID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func addPrice(supplierID: String, draft: PurchasingPriceDraft) async throws {
        let id = try await workspaceID()
        let body = Components.Schemas.NewSupplierPrice(
            currency: draft.currency.cleaned.uppercased(),
            item_id: draft.itemID,
            lead_time_days: Int32(draft.leadTimeDays.cleaned),
            min_quantity: DailyInput.amount(draft.minQuantity),
            price: DailyInput.amount(draft.price) ?? 0,
            valid_from: PurchasingFormat.string(from: draft.validFrom),
            valid_to: nil
        )
        let signature = try RetryKeys.Signature(
            operation: "supplierprice_create", workspaceID: id, ids: ["id": supplierID], body: body
        )
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.supplierprice_create(
                    .init(path: .init(workspace_id: id, id: supplierID), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func addDocument(supplierID: String, draft: PurchasingDocumentDraft) async throws {
        let id = try await workspaceID()
        let body = Components.Schemas.NewSupplierDocument(
            document_no: draft.documentNo.nonEmpty,
            expires_on: draft.hasExpiry ? PurchasingFormat.string(from: draft.expiresOn) : nil,
            issued_on: nil,
            kind: draft.kind,
            title: draft.title.cleaned
        )
        let signature = try RetryKeys.Signature(
            operation: "supplierdocument_create", workspaceID: id, ids: ["id": supplierID], body: body
        )
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.supplierdocument_create(
                    .init(path: .init(workspace_id: id, id: supplierID), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func createOrder(_ draft: PurchasingOrderDraft) async throws {
        let id = try await workspaceID()
        let lines = draft.lines.map { line in
            Components.Schemas.NewOrderLine(
                description: line.description.nonEmpty,
                discount_pct: DailyInput.amount(line.discount),
                item_id: line.itemID.nonEmpty,
                quantity: DailyInput.amount(line.quantity) ?? 0,
                tax_rate: DailyInput.amount(line.taxRate),
                unit: line.unit.cleaned,
                unit_price: DailyInput.amount(line.unitPrice) ?? 0
            )
        }
        let body = Components.Schemas.NewPurchaseOrder(
            currency: draft.currency.cleaned.uppercased(),
            delivery_terms: draft.deliveryTerms.nonEmpty,
            exchange_rate: DailyInput.amount(draft.exchangeRate),
            expected_date: draft.hasExpectedDate ? PurchasingFormat.string(from: draft.expectedDate) : nil,
            lines: lines,
            notes: draft.notes.nonEmpty,
            order_date: draft.orderDate,
            payment_terms: draft.paymentTerms.nonEmpty,
            supplier_id: draft.supplierID,
            warehouse_id: draft.warehouseID.nonEmpty
        )
        let signature = try RetryKeys.Signature(operation: "purchaseorder_create", workspaceID: id, body: body)
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.purchaseorder_create(
                    .init(path: .init(workspace_id: id), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func updateOrder(id orderID: String, version: Int, draft: PurchasingOrderDraft) async throws {
        let id = try await workspaceID()
        let lines: [[String: Any]] = draft.lines.map { line in
            var value: [String: Any] = [
                "quantity": DailyInput.amount(line.quantity) ?? 0,
                "unit": line.unit.cleaned,
                "unit_price": DailyInput.amount(line.unitPrice) ?? 0,
            ]
            if let item = line.itemID.nonEmpty { value["item_id"] = item }
            if let text = line.description.nonEmpty { value["description"] = text }
            if let discount = DailyInput.amount(line.discount) { value["discount_pct"] = discount }
            if let tax = DailyInput.amount(line.taxRate) { value["tax_rate"] = tax }
            return value
        }
        var patch: [String: Any] = [
            "supplier_id": draft.supplierID,
            "currency": draft.currency.cleaned.uppercased(),
            "lines": lines,
        ]
        let expected = draft.hasExpectedDate ? PurchasingFormat.string(from: draft.expectedDate) : ""
        let optional = [
            "warehouse_id": draft.warehouseID, "expected_date": expected,
            "payment_terms": draft.paymentTerms, "delivery_terms": draft.deliveryTerms, "notes": draft.notes,
        ]
        for (name, value) in optional {
            patch[name] = value.nonEmpty.map { $0 as Any } ?? NSNull()
        }
        if let rate = DailyInput.amount(draft.exchangeRate) { patch["exchange_rate"] = rate }
        let data = try JSONSerialization.data(withJSONObject: patch)
        let api = api
        try await APIClient.withBody(data, ifMatch: ifMatch(version)) {
            let output = try await api.client.purchaseorder_update(
                .init(
                    path: .init(workspace_id: id, id: orderID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func decide(id orderID: String, version: Int, approve: Bool, reason: String?) async throws {
        let id = try await workspaceID()
        let body = Components.Schemas.OrderDecision(
            decision: approve ? "approve" : "reject",
            reason: reason?.nonEmpty
        )
        let signature = try RetryKeys.Signature(
            operation: "purchaseorder_decide", workspaceID: id,
            ids: ["id": orderID, "version": String(version)], body: body
        )
        let api = api
        let match = ifMatch(version)
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key, ifMatch: match) {
                let output = try await api.client.purchaseorder_decide(
                    .init(path: .init(workspace_id: id, id: orderID), body: .json(body))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func step(
        id orderID: String,
        version: Int,
        action: PurchasingOrderAction,
        date: Date?,
        reason: String?
    ) async throws {
        let id = try await workspaceID()
        let body = Components.Schemas.OrderStatusAction(
            action: action.rawValue,
            confirmed_date: date.map { PurchasingFormat.string(from: $0) },
            reason: reason?.nonEmpty
        )
        let signature = try RetryKeys.Signature(
            operation: "purchaseorder_status", workspaceID: id,
            ids: ["id": orderID, "version": String(version)], body: body
        )
        let api = api
        let match = ifMatch(version)
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key, ifMatch: match) {
                let output = try await api.client.purchaseorder_status(
                    .init(path: .init(workspace_id: id, id: orderID), body: .json(body))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }
}
