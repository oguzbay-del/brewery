import Foundation

/// The customer operations of the server that the iOS screens use.
protocol CustomerService: Sendable {
    func customers(search: String, status: String?) async throws -> [Customer]
    func customer(id: String) async throws -> Customer
    func createCustomer(_ draft: CustomerDraft) async throws
    func updateCustomer(id: String, version: Int, from old: CustomerDraft, to new: CustomerDraft) async throws
    func deliveryPoints(customerID: String) async throws -> [CustomerDeliveryPoint]
    func createPoint(customerID: String, draft: DeliveryPointDraft) async throws
    func updatePoint(
        customerID: String,
        id: String,
        version: Int,
        from old: DeliveryPointDraft,
        to new: DeliveryPointDraft
    ) async throws
    func prices(customerID: String) async throws -> [CustomerProductPrice]
    func visits(customerID: String) async throws -> [CustomerVisitRecord]
    func createVisit(customerID: String, draft: CustomerVisitDraft) async throws
    func updateVisit(id: String, version: Int, from old: CustomerVisitDraft, to new: CustomerVisitDraft) async throws
}

/// The live service. It uses the workspace, paging, decoding and retry helpers of Purchasing.
struct LiveCustomerService: CustomerService {
    let base: LivePurchasingService

    init(api: APIClient, workspace: WorkspaceResolver, retryKeys: RetryKeys = .shared) {
        base = LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    func customers(search: String, status: String?) async throws -> [Customer] {
        let id = try await base.workspaceID()
        let api = base.api
        let query = search.nonEmpty
        return try await base.pages(Customer.self) { cursor in
            let output = try await api.client.customer_list(
                .init(
                    path: .init(workspace_id: id),
                    query: .init(q: query, status: status, limit: 100, cursor: cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }.items
    }

    func customer(id customerID: String) async throws -> Customer {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await APIClient.capturing(capture) {
            let output = try await api.client.customer_get(.init(path: .init(workspace_id: id, id: customerID)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode(Customer.self, from: capture)
    }

    func deliveryPoints(customerID: String) async throws -> [CustomerDeliveryPoint] {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await APIClient.capturing(capture) {
            let output = try await api.client.deliverypoint_list(
                .init(path: .init(workspace_id: id, id: customerID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode([CustomerDeliveryPoint].self, from: capture)
    }

    func prices(customerID: String) async throws -> [CustomerProductPrice] {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await APIClient.capturing(capture) {
            let output = try await api.client.customerprice_list(
                .init(path: .init(workspace_id: id, id: customerID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode([CustomerProductPrice].self, from: capture)
    }

    func visits(customerID: String) async throws -> [CustomerVisitRecord] {
        let id = try await base.workspaceID()
        let api = base.api
        return try await base.pages(CustomerVisitRecord.self) { cursor in
            let output = try await api.client.customervisit_list(
                .init(
                    path: .init(workspace_id: id),
                    query: .init(customer_id: customerID, limit: 100, cursor: cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }.items
    }
}
