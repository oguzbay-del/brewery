import Foundation

/// A create keeps its `Idempotency-Key` until a success or a final refusal. A change sends
/// `If-Match` and the changed fields only.
extension LiveCustomerService {
    func createCustomer(_ draft: CustomerDraft) async throws {
        let id = try await base.workspaceID()
        let body = draft.body
        let signature = try RetryKeys.Signature(operation: "customer_create", workspaceID: id, body: body)
        let api = base.api
        try await base.retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.customer_create(
                    .init(path: .init(workspace_id: id), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func updateCustomer(
        id customerID: String,
        version: Int,
        from old: CustomerDraft,
        to new: CustomerDraft
    ) async throws {
        let id = try await base.workspaceID()
        let data = try CustomerMergePatch.data(from: old.body, to: new.body)
        let api = base.api
        try await APIClient.withBody(data, ifMatch: "\"\(version)\"") {
            let output = try await api.client.customer_update(
                .init(
                    path: .init(workspace_id: id, id: customerID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func createPoint(customerID: String, draft: DeliveryPointDraft) async throws {
        let id = try await base.workspaceID()
        let body = draft.body
        let signature = try RetryKeys.Signature(
            operation: "deliverypoint_create", workspaceID: id, ids: ["id": customerID], body: body
        )
        let api = base.api
        try await base.retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.deliverypoint_create(
                    .init(path: .init(workspace_id: id, id: customerID), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func updatePoint(
        customerID: String,
        id pointID: String,
        version: Int,
        from old: DeliveryPointDraft,
        to new: DeliveryPointDraft
    ) async throws {
        let id = try await base.workspaceID()
        let data = try CustomerMergePatch.data(from: old.body, to: new.body)
        let api = base.api
        try await APIClient.withBody(data, ifMatch: "\"\(version)\"") {
            let output = try await api.client.deliverypoint_update(
                .init(
                    path: .init(workspace_id: id, id: customerID, point_id: pointID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func createVisit(customerID: String, draft: CustomerVisitDraft) async throws {
        let id = try await base.workspaceID()
        let body = draft.body
        let signature = try RetryKeys.Signature(
            operation: "customervisit_create", workspaceID: id, ids: ["id": customerID], body: body
        )
        let api = base.api
        try await base.retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.customervisit_create(
                    .init(path: .init(workspace_id: id, id: customerID), body: .json(body))
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func updateVisit(
        id visitID: String,
        version: Int,
        from old: CustomerVisitDraft,
        to new: CustomerVisitDraft
    ) async throws {
        let id = try await base.workspaceID()
        let data = try CustomerMergePatch.data(from: old.body, to: new.body)
        let api = base.api
        try await APIClient.withBody(data, ifMatch: "\"\(version)\"") {
            let output = try await api.client.customervisit_update(
                .init(
                    path: .init(workspace_id: id, id: visitID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}
