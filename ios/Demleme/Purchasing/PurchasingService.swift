import Foundation

enum PurchasingServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// The purchasing operations of the server that the iOS screens use.
protocol PurchasingService: Sendable {
    func suppliers(search: String, status: String?) async throws -> [PurchasingSupplier]
    func supplier(id: String) async throws -> PurchasingSupplier
    func createSupplier(_ draft: PurchasingSupplierDraft) async throws
    func updateSupplier(id: String, version: Int, draft: PurchasingSupplierDraft) async throws
    func prices(supplierID: String) async throws -> [PurchasingPrice]
    func addPrice(supplierID: String, draft: PurchasingPriceDraft) async throws
    func documents(supplierID: String) async throws -> [PurchasingDocument]
    func addDocument(supplierID: String, draft: PurchasingDocumentDraft) async throws
    func items() async throws -> [PurchasingItem]
    func warehouses() async throws -> [PurchasingWarehouse]
    func orders(status: String?) async throws -> [PurchasingOrder]
    func order(id: String) async throws -> PurchasingOrder
    func createOrder(_ draft: PurchasingOrderDraft) async throws
    func updateOrder(id: String, version: Int, draft: PurchasingOrderDraft) async throws
    func decide(id: String, version: Int, approve: Bool, reason: String?) async throws
    func step(
        id: String,
        version: Int,
        action: PurchasingOrderAction,
        date: Date?,
        reason: String?
    ) async throws
}

/// Pages that one list reads at most. A longer list shows its first pages only.
private let maxPages = 10

struct LivePurchasingService: PurchasingService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys: RetryKeys = .shared

    func workspaceID() async throws -> String {
        guard let id = try await workspace.workspaceID() else { throw PurchasingServiceError.noWorkspace }
        return id
    }

    func decode<Value: Decodable>(_ type: Value.Type, from capture: APIResponseCapture) throws -> Value {
        guard let data = capture.data else { throw PurchasingServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw PurchasingServiceError.unreadableResponse
        }
    }

    /// Reads all pages of a list. `call` sends one request for one cursor.
    private func pages<Item: Decodable & Sendable>(
        _ type: Item.Type,
        call: @escaping @Sendable (_ cursor: String?) async throws -> Void
    ) async throws -> [Item] {
        var items: [Item] = []
        var cursor: String?
        for _ in 0..<maxPages {
            let capture = APIResponseCapture()
            let current = cursor
            try await APIClient.capturing(capture) {
                try await call(current)
            }
            let page = try decode(PurchasingPage<Item>.self, from: capture)
            items += page.items
            cursor = page.nextCursor
            if cursor == nil { break }
        }
        return items
    }

    func suppliers(search: String, status: String?) async throws -> [PurchasingSupplier] {
        let id = try await workspaceID()
        let api = api
        let query = search.nonEmpty
        return try await pages(PurchasingSupplier.self) { cursor in
            let output = try await api.client.supplier_list(
                .init(
                    path: .init(workspace_id: id),
                    query: .init(q: query, status: status, limit: 100, cursor: cursor)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func supplier(id supplierID: String) async throws -> PurchasingSupplier {
        let id = try await workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.supplier_get(.init(path: .init(workspace_id: id, id: supplierID)))
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try decode(PurchasingSupplier.self, from: capture)
    }

    func prices(supplierID: String) async throws -> [PurchasingPrice] {
        let id = try await workspaceID()
        let api = api
        return try await pages(PurchasingPrice.self) { cursor in
            let output = try await api.client.supplierprice_list(
                .init(path: .init(workspace_id: id, id: supplierID), query: .init(limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func documents(supplierID: String) async throws -> [PurchasingDocument] {
        let id = try await workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.supplierdocument_list(.init(path: .init(workspace_id: id, id: supplierID)))
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try decode([PurchasingDocument].self, from: capture)
    }

    func items() async throws -> [PurchasingItem] {
        let id = try await workspaceID()
        let api = api
        return try await pages(PurchasingItem.self) { cursor in
            let output = try await api.client.purchaseitem_list(
                .init(path: .init(workspace_id: id), query: .init(active: true, limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func warehouses() async throws -> [PurchasingWarehouse] {
        let id = try await workspaceID()
        let api = api
        return try await pages(PurchasingWarehouse.self) { cursor in
            let output = try await api.client.warehouse_list(
                .init(path: .init(workspace_id: id), query: .init(active: true, limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func orders(status: String?) async throws -> [PurchasingOrder] {
        let id = try await workspaceID()
        let api = api
        return try await pages(PurchasingOrder.self) { cursor in
            let output = try await api.client.purchaseorder_list(
                .init(path: .init(workspace_id: id), query: .init(status: status, limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func order(id orderID: String) async throws -> PurchasingOrder {
        let id = try await workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.purchaseorder_get(.init(path: .init(workspace_id: id, id: orderID)))
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try decode(PurchasingOrder.self, from: capture)
    }
}
