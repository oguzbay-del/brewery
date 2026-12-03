import Foundation

enum ScreenDeliverySource: Sendable {
    case waterProfiles
    case mashProfiles
    case ingredients
    case importPreview(id: String)
    case batchSummary(id: String)
    case recipeComparison(leftID: String, rightID: String)
}

struct LiveScreenDeliveryService: ScreenDeliveryService {
    let api: APIClient
    let workspaceID: String
    let source: ScreenDeliverySource

    func load(cursor: String?) async throws -> ScreenDeliveryPage {
        let data: Data
        switch source {
        case .waterProfiles:
            var query = Operations.water_profiles_list.Input.Query()
            query.cursor = cursor
            let requestQuery = query
            data = try await capturedBody {
                try await api.client.water_profiles_list(
                    .init(path: .init(workspace_id: workspaceID), query: requestQuery)
                )
            }
        case .mashProfiles:
            var query = Operations.mash_profiles_list.Input.Query()
            query.cursor = cursor
            let requestQuery = query
            data = try await capturedBody {
                try await api.client.mash_profiles_list(
                    .init(path: .init(workspace_id: workspaceID), query: requestQuery)
                )
            }
        case .ingredients:
            var query = Operations.ingredient_list.Input.Query()
            query.cursor = cursor
            let requestQuery = query
            data = try await capturedBody {
                try await api.client.ingredient_list(
                    .init(path: .init(workspace_id: workspaceID), query: requestQuery)
                )
            }
        case let .importPreview(id):
            data = try await capturedBody {
                try await api.client.import_get(
                    .init(path: .init(workspace_id: workspaceID, id: id))
                )
            }
        case let .batchSummary(id):
            data = try await capturedBody {
                try await api.client.batch_summary(
                    .init(path: .init(workspace_id: workspaceID, id: id))
                )
            }
        case let .recipeComparison(leftID, rightID):
            data = try await capturedBody {
                try await api.client.recipe_version_compare(
                    .init(path: .init(workspace_id: workspaceID, id: leftID, other_id: rightID))
                )
            }
        }
        return try ScreenDeliveryJSONParser.parse(data, source: source)
    }

    private func capturedBody<Output: Sendable>(
        _ operation: @escaping @Sendable () async throws -> Output
    ) async throws -> Data {
        let capture = APIResponseCapture()
        _ = try await APIClient.capturing(capture) { try await operation() }
        guard let data = capture.data else {
            throw APIError.unexpected(status: 0)
        }
        return data
    }
}

enum ScreenDeliveryJSONParser {
    static func parse(_ data: Data, source: ScreenDeliverySource) throws -> ScreenDeliveryPage {
        guard let root = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            if let array = try JSONSerialization.jsonObject(with: data) as? [[String: Any]] {
                return ScreenDeliveryPage(
                    records: array.enumerated().map { record($0.element, index: $0.offset) },
                    nextCursor: nil
                )
            }
            throw ScreenDeliveryParseError.invalidRoot
        }

        let values: [[String: Any]]
        switch source {
        case .importPreview:
            values = root["recipes"] as? [[String: Any]] ?? [root]
        case .waterProfiles, .mashProfiles, .ingredients:
            guard let items = root["items"] as? [[String: Any]] else {
                throw ScreenDeliveryParseError.missingItems
            }
            values = items
        case .batchSummary, .recipeComparison:
            values = [root]
        }
        return ScreenDeliveryPage(
            records: values.enumerated().map { record($0.element, index: $0.offset) },
            nextCursor: (root["next_cursor"] as? String)?.nilIfEmpty
        )
    }

    private static func record(_ object: [String: Any], index: Int) -> ScreenDeliveryRecord {
        let title = string(object["name"])
            ?? string(object["file_name"])
            ?? string(object["title"])
            ?? string(object["kind"])
            ?? ""
        let identifier = string(object["id"]) ?? "item-\(index)"
        let subtitle = string(object["subtitle"]) ?? string(object["kind"]) ?? string(object["format"])
        let status = string(object["status"]) ?? string(object["source"])
        let excluded = [
            "id", "name", "title", "file_name", "kind", "format", "status", "source",
            "created_at", "updated_at", "deleted_at",
        ]
        let fields = object.keys
            .filter { !excluded.contains($0) && !Self.isCursor($0) }
            .sorted()
            .compactMap { key -> ScreenDeliveryField? in
                guard let value = object[key], !(value is NSNull),
                      let text = displayText(value) else { return nil }
                return ScreenDeliveryField(id: key, value: text)
            }
        return ScreenDeliveryRecord(
            id: identifier,
            title: title,
            subtitle: subtitle,
            status: status,
            fields: fields
        )
    }

    private static func string(_ value: Any?) -> String? {
        value as? String
    }

    private static func displayText(_ value: Any) -> String? {
        switch value {
        case let value as String: return value
        case let value as NSNumber:
            return value.stringValue
        case let value as [Any]:
            if value.isEmpty { return "0" }
            guard JSONSerialization.isValidJSONObject(value),
                  let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else {
                return nil
            }
            return String(data: data, encoding: .utf8)
        case let value as [String: Any]:
            guard JSONSerialization.isValidJSONObject(value),
                  let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]) else {
                return nil
            }
            return String(data: data, encoding: .utf8)
        default:
            return nil
        }
    }

    private static func isCursor(_ key: String) -> Bool {
        key == "next_cursor"
    }
}

enum ScreenDeliveryParseError: Error {
    case invalidRoot
    case missingItems
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}
