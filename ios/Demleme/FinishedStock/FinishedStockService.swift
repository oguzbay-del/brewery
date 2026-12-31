import Foundation

/// The finished goods operations of the server that the iOS screens use.
protocol FinishedStockService: Sendable {
    func stock() async throws -> [FinishedStockRow]
    func lots(status: String?) async throws -> [FinishedLot]
    func lot(id: String) async throws -> FinishedLotDetail
    /// Warehouse names by id. Empty when the role cannot read the warehouses.
    func warehouseNames() async -> [String: String]
    func changeStatus(id: String, version: Int, status: String, reason: String?) async throws
    func adjust(id: String, quantity: Int, reason: String) async throws
}

/// The live service. It uses the workspace, decoding and retry helpers of Purchasing.
struct LiveFinishedStockService: FinishedStockService {
    private let base: LivePurchasingService

    init(api: APIClient, workspace: WorkspaceResolver, retryKeys: RetryKeys = .shared) {
        base = LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    func stock() async throws -> [FinishedStockRow] {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await APIClient.capturing(capture) {
            let output = try await api.client.finishedstock_list(.init(path: .init(workspace_id: id)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode([FinishedStockRow].self, from: capture)
    }

    func lots(status: String?) async throws -> [FinishedLot] {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await APIClient.capturing(capture) {
            let output = try await api.client.finishedlot_list(
                .init(path: .init(workspace_id: id), query: .init(status: status))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode([FinishedLot].self, from: capture)
    }

    func lot(id lotID: String) async throws -> FinishedLotDetail {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let api = base.api
        try await APIClient.capturing(capture) {
            let output = try await api.client.finishedlot_get(.init(path: .init(workspace_id: id, id: lotID)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try base.decode(FinishedLotDetail.self, from: capture)
    }

    func warehouseNames() async -> [String: String] {
        let warehouses = (try? await base.warehouses())?.items ?? []
        return Dictionary(warehouses.map { ($0.id, $0.name) }, uniquingKeysWith: { first, _ in first })
    }

    /// No idempotency key: `If-Match` stops a second send, and the screen then reads the lot again.
    func changeStatus(id lotID: String, version: Int, status: String, reason: String?) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.FinishedLotStatus(reason: reason, status: status)
        let etag = "\"\(version)\""
        let output = try await base.api.client.finishedlot_status(
            .init(
                path: .init(workspace_id: id, id: lotID),
                headers: .init(If_hyphen_Match: etag),
                body: .json(body)
            )
        )
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }

    func adjust(id lotID: String, quantity: Int, reason: String) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.NewFinishedAdjustment(quantity: Int32(quantity), reason: reason)
        let signature = try RetryKeys.Signature(
            operation: "finishedlot_adjust", workspaceID: id, ids: ["id": lotID], body: body
        )
        let api = base.api
        try await base.retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.finishedlot_adjust(
                    .init(path: .init(workspace_id: id, id: lotID), body: .json(body))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }
}
