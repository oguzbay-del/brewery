import Foundation

// Screen E15 (pane-bs): batch summary. The server calculates every value.
// The client sends one actual value and shows the new response. This file has no formula.

/// One line of the batch summary: the plan value and, when the server has it, the actual value.
struct IPadE15Line: Equatable, Identifiable, Sendable {
    /// Server line id. The client uses it in the actuals path.
    let id: String
    /// Server line kind (for example `og`). The client uses it for the catalog key and the actuals path.
    let kind: String
    /// Server label. The client shows it when the catalog has no text for `kind`.
    let label: String?
    let planned: Double?
    let actual: Double?
    /// Catalog unit code. The server sends the value in this unit; the client does not convert it.
    let unitCode: String?
}

/// Batch summary response of one batch.
struct IPadE15BatchSummary: Equatable, Sendable {
    let batchID: String
    let title: String
    let status: String?
    let lines: [IPadE15Line]
    /// Tasting note from the `batch_summary` response. The client adds no tasting field.
    let tastingNote: String?

    var isEmpty: Bool {
        lines.isEmpty && tastingNote == nil
    }
}

/// Actual value of one line. The client sends the value and shows the new server response.
struct IPadE15ActualInput: Equatable, Sendable {
    let lineKind: String
    let lineID: String
    let value: Double
}

protocol IPadE15BatchSummaryService: Sendable {
    func summary(batchID: String) async throws -> IPadE15BatchSummary
    func saveActual(_ input: IPadE15ActualInput, batchID: String) async throws -> IPadE15BatchSummary
}

enum IPadE15BatchSummaryServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE15BatchSummaryService: IPadE15BatchSummaryService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func summary(batchID: String) async throws -> IPadE15BatchSummary {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.batch_summary(
                .init(path: .init(workspace_id: workspaceID, id: batchID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try IPadE15BatchSummaryDecoder.summary(from: data, batchID: batchID)
    }

    func saveActual(_ input: IPadE15ActualInput, batchID: String) async throws -> IPadE15BatchSummary {
        let workspaceID = try await requireWorkspace()
        // Generated from `PUT /v1/workspaces/{workspace_id}/batches/{id}/actuals/{line_kind}/{line_id}`.
        // The server writes the value and returns the new state. This call only sends the value.
        _ = try await capture {
            let output = try await api.client.batch_actuals_put(
                .init(
                    path: .init(
                        workspace_id: workspaceID,
                        id: batchID,
                        line_kind: input.lineKind,
                        line_id: input.lineID
                    ),
                    body: .json(.init(value: input.value))
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try await summary(batchID: batchID)
    }
}

private extension LiveIPadE15BatchSummaryService {
    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE15BatchSummaryServiceError.noWorkspace
        }
        return workspaceID
    }

    private func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE15BatchSummaryServiceError.unreadableResponse
        }
        return data
    }
}

/// Reads the `batch_summary` response. A field that the response does not have stays empty,
/// so the screen shows only the values that the server sent.
enum IPadE15BatchSummaryDecoder {
    static func summary(from data: Data, batchID: String) throws -> IPadE15BatchSummary {
        guard let root = try? JSONSerialization.jsonObject(with: data),
              let object = root as? [String: Any]
        else {
            throw IPadE15BatchSummaryServiceError.unreadableResponse
        }
        let content = object["summary"] as? [String: Any] ?? object
        let batch = object["batch"] as? [String: Any]
            ?? content["batch"] as? [String: Any]
            ?? object
        let lines = lineObjects(in: content, fallback: object)
            .enumerated()
            .compactMap { index, item in line(from: item, index: index) }
        return IPadE15BatchSummary(
            batchID: batchID,
            title: string(in: batch, keys: ["name", "title", "batch_no"]) ?? batchID,
            status: string(in: batch, keys: ["status", "state"]),
            lines: lines,
            tastingNote: tastingNote(in: content, batch: batch)
        )
    }

    private static func lineObjects(
        in content: [String: Any],
        fallback object: [String: Any]
    ) -> [[String: Any]] {
        lineArray(in: content) ?? lineArray(in: object) ?? []
    }

    private static func lineArray(in object: [String: Any]) -> [[String: Any]]? {
        for key in ["lines", "rows", "steps", "items", "actuals"] {
            if let value = object[key] as? [[String: Any]] {
                return value
            }
        }
        return nil
    }

    private static func line(from object: [String: Any], index: Int) -> IPadE15Line? {
        let kind = string(in: object, keys: ["line_kind", "kind", "stage", "type"]) ?? ""
        let label = string(in: object, keys: ["label", "name", "title"])
        let planned = number(in: object, keys: ["planned", "planned_value", "plan", "target"])
        let actual = number(in: object, keys: ["actual", "actual_value", "value"])
        if kind.isEmpty, label == nil, planned == nil, actual == nil {
            return nil
        }
        let identifier = string(in: object, keys: ["line_id", "id", "key"]) ?? "\(kind)-\(index)"
        return IPadE15Line(
            id: identifier,
            kind: kind,
            label: label,
            planned: planned,
            actual: actual,
            unitCode: string(in: object, keys: ["unit", "unit_code", "unit_symbol"])
        )
    }

    private static func tastingNote(in content: [String: Any], batch: [String: Any]) -> String? {
        let keys = ["tasting_note", "tasting_notes", "tasting"]
        return string(in: content, keys: keys) ?? string(in: batch, keys: keys)
    }

    private static func string(in object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            guard let value = object[key] as? String else { continue }
            let text = value.trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty {
                return text
            }
        }
        return nil
    }

    private static func number(in object: [String: Any], keys: [String]) -> Double? {
        for key in keys {
            if let value = object[key] as? Double {
                return value
            }
            if let value = object[key] as? String, let parsed = Double(value) {
                return parsed
            }
        }
        return nil
    }
}
