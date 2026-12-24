import CoreFoundation
import Foundation

protocol IPadE36SearchService: Sendable {
    func search(_ query: String) async throws -> IPadSearchSnapshot
}

struct IPadSearchField: Equatable, Sendable {
    let label: String
    let value: String
}

struct IPadSearchRecord: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let summary: String?
    let fields: [IPadSearchField]
    /// The `type` of the hit: `recipe`, `batch`, `ingredient` or `stock`.
    var kind: String?
}

/// The record that a search result opens. The kinds follow `searchHitHash` of the web.
/// A kind without a screen has no target, so its result is not a button.
enum SearchRecordTarget: Hashable, Sendable {
    case recipe(String)
    case batch(String)
    /// An ingredient or a stock lot: the stock screen (E07), as on the web.
    case inventory

    init?(kind: String?, id: String) {
        switch kind {
        case "recipe": self = .recipe(id)
        case "batch": self = .batch(id)
        case "ingredient", "stock": self = .inventory
        default: return nil
        }
    }

    /// From the row id `<type>:<id>` of the iPhone search list.
    init?(rowID: String) {
        let parts = rowID.split(separator: ":", maxSplits: 1).map(String.init)
        guard parts.count == 2 else { return nil }
        self.init(kind: parts[0], id: parts[1])
    }
}

struct IPadSearchSnapshot: Equatable, Sendable {
    let query: String
    let records: [IPadSearchRecord]

    var isEmpty: Bool { records.isEmpty }
}

enum IPadE36SearchServiceError: Error, Equatable, Sendable {
    case emptyQuery
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE36SearchService: IPadE36SearchService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func search(_ query: String) async throws -> IPadSearchSnapshot {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw IPadE36SearchServiceError.emptyQuery
        }
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE36SearchServiceError.noWorkspace
        }
        let data = try await capture {
            let output = try await api.client.search(
                .init(path: .init(workspace_id: workspaceID), query: .init(q: trimmed))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let records = try decodeRecords(data)
        return IPadSearchSnapshot(query: trimmed, records: records)
    }
}

private extension LiveIPadE36SearchService {
    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE36SearchServiceError.unreadableResponse
        }
        return data
    }

    func decodeRecords(_ data: Data) throws -> [IPadSearchRecord] {
        let object = try JSONSerialization.jsonObject(with: data)
        let objects: [[String: Any]]
        if let page = object as? [String: Any] {
            if let results = Self.firstArray(
                in: page,
                keys: ["results", "items", "hits", "records"]
            ) {
                objects = results
            } else {
                objects = [page]
            }
        } else if let array = object as? [[String: Any]] {
            objects = array
        } else {
            throw IPadE36SearchServiceError.unreadableResponse
        }
        return objects.compactMap { IPadSearchRecord($0) }
    }

    static func firstArray(
        in object: [String: Any],
        keys: [String]
    ) -> [[String: Any]]? {
        for key in keys {
            if let records = object[key] as? [[String: Any]] { return records }
        }
        return nil
    }
}

private extension IPadSearchRecord {
    static let idKeys = ["id", "record_id", "uuid"]
    static let titleKeys = ["title", "name", "label", "code", "ingredient_name", "client_name"]
    static let summaryKeys = [
        "kind", "type", "subtitle", "summary", "description",
        "stage", "status", "method", "mode",
    ]
    static let visibleFieldKeys = [
        "kind", "type", "status", "stage", "method", "mode", "region", "code",
        "recipe_id", "batch_id", "ingredient_name", "lot_code", "quantity", "unit",
        "measured_at", "value", "source", "version", "updated_at", "created_at",
    ]

    init?(_ object: [String: Any]) {
        guard let id = Self.first(object, keys: Self.idKeys) else {
            return nil
        }
        let title = Self.first(object, keys: Self.titleKeys) ?? id
        let summary = Self.first(object, keys: Self.summaryKeys)
        let fields = Self.visibleFieldKeys.compactMap { key -> IPadSearchField? in
            guard let raw = object[key] else { return nil }
            guard let value = Self.scalar(raw) else { return nil }
            return IPadSearchField(label: IPadText.fieldLabel(key), value: value)
        }
        self.init(id: id, title: title, summary: summary, fields: fields, kind: Self.scalar(object["type"]))
    }

    private static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) { return value }
        }
        return nil
    }

    private static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String: value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default: nil
        }
    }
}
