import CoreFoundation
import Foundation

/// The recipe kinds of the E33 screen: mead, cider and seltzer (Home mode only).
/// The set is closed; the screen does not show any other recipe kind.
enum IPadE33RecipeKind: String, CaseIterable, Sendable {
    case mead
    case cider
    case seltzer

    /// Catalog key of the visible name of the kind.
    var catalogKey: String { "recipe.kind.\(rawValue)" }
}

protocol IPadE33RecipeKindService: Sendable {
    func overview() async throws -> IPadScreenSnapshot
    func detail(recordID: String) async throws -> IPadScreenSnapshot
}

enum IPadE33RecipeKindServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE33RecipeKindService: IPadE33RecipeKindService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    /// Loads one section for each kind of the filter.
    ///
    /// The filter runs on the server query (`kind`). The returned list is not
    /// filtered again on the device.
    func overview() async throws -> IPadScreenSnapshot {
        let workspaceID = try await requireWorkspace()
        var sections: [IPadScreenSection] = []
        for kind in IPadE33RecipeKind.allCases {
            sections.append(try await loadKind(workspaceID: workspaceID, kind: kind))
        }
        return IPadScreenSnapshot(sections: sections)
    }

    func detail(recordID: String) async throws -> IPadScreenSnapshot {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.recipe_get(
                .init(path: .init(workspace_id: workspaceID, id: recordID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return IPadScreenSnapshot(
            sections: [try decodeSection(data, title: IPadText.state("details"))]
        )
    }
}

private extension LiveIPadE33RecipeKindService {
    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE33RecipeKindServiceError.noWorkspace
        }
        return workspaceID
    }

    private func loadKind(
        workspaceID: String,
        kind: IPadE33RecipeKind
    ) async throws -> IPadScreenSection {
        let data = try await capture {
            var query = Operations.recipe_list.Input.Query()
            query.limit = 200
            query.kind = kind.rawValue
            let output = try await api.client.recipe_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSection(data, title: IPadText.state(kind.catalogKey))
    }

    private func capture(
        _ operation: @escaping @Sendable () async throws -> Void
    ) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE33RecipeKindServiceError.unreadableResponse
        }
        return data
    }

    private func decodeSection(_ data: Data, title: String) throws -> IPadScreenSection {
        let object = try JSONSerialization.jsonObject(with: data)
        let objects: [[String: Any]]
        if let page = object as? [String: Any] {
            if let records = Self.firstArray(in: page, keys: ["items", "recipes"]) {
                objects = records
            } else {
                objects = [page]
            }
        } else if let array = object as? [[String: Any]] {
            objects = array
        } else {
            throw IPadE33RecipeKindServiceError.unreadableResponse
        }
        return section(title: title, objects: objects)
    }

    private func section(title: String, objects: [[String: Any]]) -> IPadScreenSection {
        let records = objects.compactMap { object -> IPadScreenRecord? in
            guard let id = Self.scalar(object["id"]) else { return nil }
            let name = Self.first(object, keys: ["name", "title", "code"]) ?? id
            let summary = Self.first(object, keys: ["kind", "type", "style"])
            return IPadScreenRecord(id: id, title: name, summary: summary, fields: [])
        }
        return IPadScreenSection(title: title, records: records)
    }

    private static func firstArray(
        in object: [String: Any],
        keys: [String]
    ) -> [[String: Any]]? {
        for key in keys {
            if let records = object[key] as? [[String: Any]] { return records }
        }
        return nil
    }

    private static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) { return value }
        }
        return nil
    }

    private static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            return value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            return IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            return NumberFormatter.localizedString(from: value, number: .decimal)
        default:
            return nil
        }
    }
}
