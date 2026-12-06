import CoreFoundation
import Foundation

/// One row of the server comparison: a field name with its two values.
struct IPadCompareField: Equatable, Sendable, Identifiable {
    let id: String
    let label: String
    let fromValue: String?
    let toValue: String?
    let isChanged: Bool
}

/// The server result for a recipe version comparison.
/// The client shows this result. The client does no calculation.
struct IPadCompareSnapshot: Equatable, Sendable {
    let fromVersion: String
    let toVersion: String
    let fields: [IPadCompareField]

    /// True when the server returned no difference rows.
    var isEmpty: Bool {
        fields.isEmpty
    }
}

protocol IPadE18CompareService: Sendable {
    func compare(fromVersionID: String, toVersionID: String) async throws -> IPadCompareSnapshot
}

enum IPadE18CompareServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE18CompareService: IPadE18CompareService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func compare(
        fromVersionID: String,
        toVersionID: String
    ) async throws -> IPadCompareSnapshot {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE18CompareServiceError.noWorkspace
        }
        // The server runs the comparison. The client only shows the response.
        let data = try await capture {
            let output = try await api.client.recipe_version_compare(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(
                        from_version_id: fromVersionID,
                        to_version_id: toVersionID
                    )
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decode(
            data,
            fromVersionID: fromVersionID,
            toVersionID: toVersionID
        )
    }
}

private extension LiveIPadE18CompareService {
    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE18CompareServiceError.unreadableResponse
        }
        return data
    }

    static func decode(
        _ data: Data,
        fromVersionID: String,
        toVersionID: String
    ) throws -> IPadCompareSnapshot {
        let json = try JSONSerialization.jsonObject(with: data)
        if let root = json as? [String: Any] {
            let rows = firstArray(
                in: root,
                keys: ["differences", "changes", "fields", "items", "rows"]
            ) ?? []
            return IPadCompareSnapshot(
                fromVersion: first(root, keys: ["from_version", "from_label"]) ?? fromVersionID,
                toVersion: first(root, keys: ["to_version", "to_label"]) ?? toVersionID,
                fields: makeFields(rows)
            )
        }
        if let rows = json as? [[String: Any]] {
            return IPadCompareSnapshot(
                fromVersion: fromVersionID,
                toVersion: toVersionID,
                fields: makeFields(rows)
            )
        }
        throw IPadE18CompareServiceError.unreadableResponse
    }

    static func makeFields(_ rows: [[String: Any]]) -> [IPadCompareField] {
        var fields: [IPadCompareField] = []
        for (index, row) in rows.enumerated() {
            if let field = makeField(index: index, row: row) {
                fields.append(field)
            }
        }
        return fields
    }

    static func makeField(index: Int, row: [String: Any]) -> IPadCompareField? {
        guard let label = first(row, keys: ["label", "field", "path", "name", "key"]) else {
            return nil
        }
        let fromValue = first(row, keys: ["from", "from_value", "a", "old", "before", "left"])
        let toValue = first(row, keys: ["to", "to_value", "b", "new", "after", "right"])
        let isChanged = bool(row["changed"])
            ?? bool(row["is_changed"])
            ?? bool(row["differs"])
            ?? (fromValue != toValue)
        return IPadCompareField(
            id: "\(index)-\(label)",
            label: label,
            fromValue: fromValue,
            toValue: toValue,
            isChanged: isChanged
        )
    }

    static func firstArray(in object: [String: Any], keys: [String]) -> [[String: Any]]? {
        for key in keys {
            if let rows = object[key] as? [[String: Any]] {
                return rows
            }
        }
        return nil
    }

    static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) {
                return value
            }
        }
        return nil
    }

    static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default:
            nil
        }
    }

    static func bool(_ value: Any?) -> Bool? {
        switch value {
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            value.boolValue
        case let value as Bool:
            value
        default:
            nil
        }
    }
}
