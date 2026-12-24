import CoreFoundation
import Foundation

/// A draft for `stock_receive` (`Receipt` schema).
struct ReceivingDraft: Equatable, Sendable {
    var ingredientID: String
    var quantity: Double
    var lotCode: String
    var unit: String
    /// Best-before day, `YYYY-MM-DD`.
    var expiresOn: String?
}

/// A draft for `stock_lot_update` (`LotPatch` schema). The spec does not allow
/// a change of `lot_code`; only `notes` (and in the future supplier and cost).
struct LotUpdateDraft: Equatable, Sendable {
    var lotID: String
    var note: String
}

/// A draft for `stock_move` with `kind: "count"` or `"consume"` (`MoveBody` schema). The lot ID
/// travels in the path; the body carries the counted amount and the reason.
struct StockMoveDraft: Equatable, Sendable {
    var lotID: String
    var countedQuantity: Double
    var reason: String
    /// `kind: "consume"`: `countedQuantity` is then the amount that leaves the lot.
    var isConsumption = false
}

/// The six stock operations of the E31 screen and no other operation.
protocol IPadE31ReceivingService: Sendable {
    /// `stock_lot_list`
    func lots() async throws -> IPadScreenSection
    /// `stock_totals`
    func totals() async throws -> IPadScreenSection
    /// `stock_lot_get`
    func lot(_ lotID: String) async throws -> IPadScreenSection
    /// `stock_receive`. A retry of the same draft must send the same key.
    func receive(_ draft: ReceivingDraft, idempotencyKey: String) async throws -> IPadScreenSection
    /// `stock_lot_update`
    func updateLot(_ draft: LotUpdateDraft) async throws -> IPadScreenSection
    /// `stock_move`. A retry of the same draft must send the same key.
    func move(_ draft: StockMoveDraft, idempotencyKey: String) async throws -> IPadScreenSection
}

enum IPadE31ReceivingServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// Catalog titles that the service and the view share.
enum IPadE31Section {
    static var totals: String {
        UiText.text("stock_receiving.count_title")
    }

    static var lots: String {
        UiText.text("stock_receiving.stock_lot")
    }
}

struct LiveIPadE31ReceivingService: IPadE31ReceivingService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func lots() async throws -> IPadScreenSection {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            var query = Operations.stock_lot_list.Input.Query()
            query.limit = 50
            let output = try await api.client.stock_lot_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSection(data, title: IPadE31Section.lots)
    }

    func totals() async throws -> IPadScreenSection {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.stock_totals(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSection(data, title: IPadE31Section.totals)
    }

    func lot(_ lotID: String) async throws -> IPadScreenSection {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.stock_lot_get(
                .init(path: .init(workspace_id: workspaceID, id: lotID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSection(data, title: IPadE31Section.lots)
    }

    func receive(_ draft: ReceivingDraft, idempotencyKey: String) async throws -> IPadScreenSection {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let body = Components.Schemas.Receipt(
                expires_on: draft.expiresOn,
                ingredient_id: draft.ingredientID,
                lot_code: draft.lotCode.isEmpty ? nil : draft.lotCode,
                quantity: draft.quantity,
                unit: draft.unit.isEmpty ? nil : draft.unit
            )
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.stock_receive(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(body)
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSection(data, title: IPadE31Section.lots)
    }

    func updateLot(_ draft: LotUpdateDraft) async throws -> IPadScreenSection {
        let workspaceID = try await requireWorkspace()
        // The server accepts only a strong version tag (`"3"`) in `If-Match`; it refuses `*`
        // with 400. Read the lot first and send its `ETag`.
        let ifMatch = try await lotETag(workspaceID: workspaceID, lotID: draft.lotID)
        let data = try await capture {
            let body = Components.Schemas.LotPatch(
                notes: draft.note.isEmpty ? nil : draft.note
            )
            // The generated header parameter percent-encodes the value (`%223%22`), so the
            // middleware sends the raw entity tag.
            let output = try await APIClient.withHeaders(ifMatch: ifMatch) {
                try await api.client.stock_lot_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: draft.lotID),
                        headers: .init(If_hyphen_Match: ifMatch),
                        body: .application_merge_hyphen_patch_plus_json(body)
                    )
                )
            }
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSection(data, title: IPadE31Section.lots)
    }

    func move(_ draft: StockMoveDraft, idempotencyKey: String) async throws -> IPadScreenSection {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let body = Components.Schemas.MoveBody(
                counted_quantity: draft.isConsumption ? nil : draft.countedQuantity,
                kind: draft.isConsumption ? "consume" : "count",
                quantity: draft.isConsumption ? draft.countedQuantity : nil,
                reason: draft.reason.isEmpty ? nil : draft.reason
            )
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.stock_move(
                    .init(
                        path: .init(workspace_id: workspaceID, id: draft.lotID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(body)
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSection(data, title: IPadE31Section.lots)
    }
}

private extension LiveIPadE31ReceivingService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE31ReceivingServiceError.noWorkspace
        }
        return workspaceID
    }

    /// The `If-Match` value for `stock_lot_update`: the `ETag` of `stock_lot_get`, or the
    /// record `version` as a strong entity tag when the response has no `ETag`.
    func lotETag(workspaceID: String, lotID: String) async throws -> String {
        let response = APIResponseCapture()
        let output = try await APIClient.capturing(response) {
            try await api.client.stock_lot_get(
                .init(path: .init(workspace_id: workspaceID, id: lotID))
            )
        }
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        if let etag = response.etag, !etag.isEmpty { return etag }
        let version = try ok.body.json.version
        return "\"\(version)\""
    }

    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE31ReceivingServiceError.unreadableResponse
        }
        return data
    }

    func decodeSection(_ data: Data, title: String) throws -> IPadScreenSection {
        let object = try JSONSerialization.jsonObject(with: data)
        let objects: [[String: Any]]
        if let page = object as? [String: Any] {
            if let records = Self.firstArray(in: page, keys: ["items", "lots"]) {
                objects = records
            } else if let singleLot = page["lot"] as? [String: Any] {
                // `MovementResult` (stock_receive and stock_move): the affected lot.
                objects = [singleLot]
            } else {
                objects = [page]
            }
        } else if let array = object as? [[String: Any]] {
            objects = array
        } else {
            throw IPadE31ReceivingServiceError.unreadableResponse
        }
        return IPadScreenSection(title: title, records: objects.map(Self.record))
    }

    /// The record title is a server value, not UI text.
    static let titleKeys = ["lot_code", "ingredient_name", "name", "code", "label"]

    /// A closed map of JSON field to catalog key. A JSON field that is not in
    /// this list is not shown, so the device does not invent a label.
    static let fieldKeys: [(key: String, catalog: String)] = [
        ("lot_code", "stock_receiving.lot_code"),
        ("ingredient_name", "stock_receiving.ingredient"),
        ("quantity", "stock_receiving.quantity"),
        ("unit", "stock_receiving.unit"),
    ]

    static func record(_ object: [String: Any]) -> IPadScreenRecord {
        let id = scalar(object["id"]) ?? UUID().uuidString
        let title = first(object, keys: titleKeys) ?? id
        let fields = fieldKeys.compactMap { entry -> IPadRecordField? in
            guard let value = scalar(object[entry.key]) else { return nil }
            return IPadRecordField(label: UiText.text(entry.catalog), value: value)
        }
        return IPadScreenRecord(id: id, title: title, summary: nil, fields: fields)
    }

    static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) { return value }
        }
        return nil
    }

    static func firstArray(in object: [String: Any], keys: [String]) -> [[String: Any]]? {
        for key in keys {
            if let records = object[key] as? [[String: Any]] { return records }
        }
        return nil
    }

    /// Shows the server value as it arrives. The function does not round.
    static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            UiText.text(value.boolValue ? "inventory.yes" : "inventory.no")
        case let value as NSNumber:
            value.stringValue
        default:
            nil
        }
    }
}
