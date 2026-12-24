import CoreFoundation
import Foundation
import OpenAPIRuntime

/// One import job on the E14 iPad screen.
struct ImportMatchJob: Equatable, Sendable {
    let id: String
    let status: String?
    let sourceName: String?
}

/// One match row. The server makes the match; this type only shows the result.
struct ImportMatch: Equatable, Sendable, Identifiable {
    let id: String
    let sourceName: String
    let targetName: String?
    let kind: String?
    let status: String?
}

/// One import job and its match rows, as the server sent them.
struct ImportMatchSnapshot: Equatable, Sendable {
    let job: ImportMatchJob
    let matches: [ImportMatch]

    /// True when the job has no match row.
    var isEmpty: Bool { matches.isEmpty }
}

enum IPadE14ImportMatchServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// The import API boundary of the E14 screen.
protocol IPadE14ImportMatchService: Sendable {
    /// Start a new import job. Calls the `import_create` operation.
    /// The file selection of the view calls this method.
    func createImport(file: Data, fileName: String?) async throws -> ImportMatchSnapshot
    /// Read one import job and its match rows. Calls the `import_get` operation.
    func loadImport(id: String) async throws -> ImportMatchSnapshot
    /// Apply the confirmed matches. Calls the `import_apply` operation.
    func applyImport(id: String) async throws -> ImportMatchSnapshot
}

struct LiveIPadE14ImportMatchService: IPadE14ImportMatchService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func createImport(file: Data, fileName: String?) async throws -> ImportMatchSnapshot {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.import_create(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(file_name: fileName),
                    body: .binary(HTTPBody(file))
                )
            )
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decode(data)
    }

    func loadImport(id: String) async throws -> ImportMatchSnapshot {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.import_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decode(data)
    }

    func applyImport(id: String) async throws -> ImportMatchSnapshot {
        let workspaceID = try await requireWorkspace()
        _ = try await capture {
            let output = try await api.client.import_apply(
                .init(path: .init(workspace_id: workspaceID, id: id), body: .json(.init()))
            )
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        // The apply answer lists the new recipes, not the import. Read the import again.
        return try await loadImport(id: id)
    }
}

private extension LiveIPadE14ImportMatchService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE14ImportMatchServiceError.noWorkspace
        }
        return workspaceID
    }

    // Raw capture keeps the response types out of this screen.
    // The server makes the matches; this code reads the JSON text only.
    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE14ImportMatchServiceError.unreadableResponse
        }
        return data
    }

    static func decode(_ data: Data) throws -> ImportMatchSnapshot {
        guard let value = try? JSONSerialization.jsonObject(with: data),
              let root = value as? [String: Any]
        else {
            throw IPadE14ImportMatchServiceError.unreadableResponse
        }
        let jobObject = ImportMatchJSON.object(in: root, keys: ImportMatchJSON.jobKeys) ?? root
        let job = try ImportMatchJob(object: jobObject)
        let rows = ImportMatchJSON.array(in: root, keys: ImportMatchJSON.rowKeys)
            ?? ImportMatchJSON.array(in: jobObject, keys: ImportMatchJSON.rowKeys)
            ?? []
        let matches = rows.enumerated().map { index, object in
            ImportMatch(object: object, fallbackID: "\(job.id)-\(index)")
        }
        return ImportMatchSnapshot(job: job, matches: matches)
    }
}

// The response keys of the import payload. The client tries the known names only.
private enum ImportMatchJSON {
    static let jobKeys = ["import", "import_job", "job"]
    static let rowKeys = ["recipes", "matches", "rows", "items", "lines"]
    static let sourceKeys = ["source_name", "source", "file_name", "name", "label", "ingredient_name"]
    static let targetKeys = [
        "target_name", "target", "destination_name", "destination", "matched_name",
    ]
    static let kindKeys = ["kind", "entity", "type"]
    static let statusKeys = ["status", "match_status", "state"]

    static func object(in dictionary: [String: Any], keys: [String]) -> [String: Any]? {
        for key in keys {
            if let value = dictionary[key] as? [String: Any] { return value }
        }
        return nil
    }

    static func array(in dictionary: [String: Any], keys: [String]) -> [[String: Any]]? {
        for key in keys {
            if let value = dictionary[key] as? [[String: Any]] { return value }
        }
        return nil
    }

    static func firstText(in object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = text(object[key]) { return value }
        }
        return nil
    }

    static func text(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            value.boolValue ? "true" : "false"
        case let value as NSNumber:
            value.stringValue
        default:
            nil
        }
    }
}

extension ImportMatchJob {
    init(object: [String: Any]) throws {
        guard let id = ImportMatchJSON.firstText(in: object, keys: ["id"]) else {
            throw IPadE14ImportMatchServiceError.unreadableResponse
        }
        self.init(
            id: id,
            status: ImportMatchJSON.firstText(in: object, keys: ImportMatchJSON.statusKeys),
            sourceName: ImportMatchJSON.firstText(in: object, keys: ImportMatchJSON.sourceKeys)
        )
    }
}

extension ImportMatch {
    init(object: [String: Any], fallbackID: String) {
        let sourceName = ImportMatchJSON.firstText(
            in: object,
            keys: ImportMatchJSON.sourceKeys
        ) ?? fallbackID
        self.init(
            id: ImportMatchJSON.firstText(in: object, keys: ["id"]) ?? fallbackID,
            sourceName: sourceName,
            targetName: ImportMatchJSON.firstText(in: object, keys: ImportMatchJSON.targetKeys),
            kind: ImportMatchJSON.firstText(in: object, keys: ImportMatchJSON.kindKeys),
            status: ImportMatchJSON.firstText(in: object, keys: ImportMatchJSON.statusKeys)
        )
    }
}
