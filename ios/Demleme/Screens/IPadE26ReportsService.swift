import Foundation

struct ReportDefinition: Equatable, Identifiable, Sendable {
    let id: String
    let title: String
    let kind: String
    let formats: [String]
}

struct ReportRunRequest: Sendable {
    let reportDefinitionID: String
    let format: String
}

struct ReportRun: Equatable, Identifiable, Sendable {
    let id: String
    let definitionID: String
    let status: String
    let format: String
    let sizeBytes: Int64?
    let createdAt: String
}

struct DashboardViewItem: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let isDefault: Bool
    let version: Int
}

struct DashboardViewDraft: Sendable {
    let name: String
}

protocol IPadE26ReportsService: Sendable {
    func definitions() async throws -> [ReportDefinition]
    func createRun(_ request: ReportRunRequest) async throws -> ReportRun
    func run(id: String) async throws -> ReportRun
    func dashboards() async throws -> [DashboardViewItem]
    func createDashboard(_ draft: DashboardViewDraft) async throws -> DashboardViewItem
    func updateDashboard(
        _ item: DashboardViewItem,
        draft: DashboardViewDraft
    ) async throws -> DashboardViewItem
    func deleteDashboard(_ item: DashboardViewItem) async throws
}

enum IPadE26ReportsError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE26ReportsService: IPadE26ReportsService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func definitions() async throws -> [ReportDefinition] {
        let workspaceID = try await resolvedWorkspaceID()
        let data = try await responseData {
            try await api.client.report_definition_list(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        let values = try decodeList(
            ReportDefinitionDTO.self,
            from: data,
            envelopes: ["items", "data"]
        )
        return values.map(\.value)
    }

    func createRun(_ request: ReportRunRequest) async throws -> ReportRun {
        let workspaceID = try await resolvedWorkspaceID()
        let body = try newReportRunBody(
            definitionID: request.reportDefinitionID,
            format: request.format
        )
        let data = try await responseData {
            try await api.client.report_run_create(
                .init(
                    path: .init(workspace_id: workspaceID),
                    body: .json(body)
                )
            )
        }
        return try decodeObject(ReportRunDTO.self, from: data).value
    }

    func run(id: String) async throws -> ReportRun {
        let workspaceID = try await resolvedWorkspaceID()
        let data = try await responseData {
            try await api.client.report_run_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
        }
        return try decodeObject(ReportRunDTO.self, from: data).value
    }

    func dashboards() async throws -> [DashboardViewItem] {
        let workspaceID = try await resolvedWorkspaceID()
        let data = try await responseData {
            try await api.client.dashboardview_list(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        let values = try decodeList(
            DashboardViewDTO.self,
            from: data,
            envelopes: ["views", "items", "data"]
        )
        return values.map(\.value)
    }

    func createDashboard(_ draft: DashboardViewDraft) async throws -> DashboardViewItem {
        let workspaceID = try await resolvedWorkspaceID()
        let body = Components.Schemas.NewDashboardView(cards: [], name: draft.name, page: .dashboard, scope: .user)
        let signature = try RetryKeys.Signature(
            operation: "dashboardview_create",
            workspaceID: workspaceID,
            body: body
        )
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            try await responseData {
                try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                    try await api.client.dashboardview_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
        }
        return try decodeObject(DashboardViewDTO.self, from: data).value
    }

    func updateDashboard(
        _ item: DashboardViewItem,
        draft: DashboardViewDraft
    ) async throws -> DashboardViewItem {
        let workspaceID = try await resolvedWorkspaceID()
        let etag = etag(for: item)
        let data = try await responseData {
            try await APIClient.withHeaders(ifMatch: etag) {
                try await api.client.dashboardview_update(
                    .init(
                        path: .init(workspace_id: workspaceID, view_id: item.id),
                        headers: .init(If_hyphen_Match: etag),
                        body: .application_merge_hyphen_patch_plus_json(.init(name: draft.name))
                    )
                )
            }
        }
        return try decodeObject(DashboardViewDTO.self, from: data).value
    }

    func deleteDashboard(_ item: DashboardViewItem) async throws {
        let workspaceID = try await resolvedWorkspaceID()
        let etag = etag(for: item)
        _ = try await APIClient.withHeaders(ifMatch: etag) {
            try await api.client.dashboardview_delete(
                .init(
                    path: .init(workspace_id: workspaceID, view_id: item.id),
                    headers: .init(If_hyphen_Match: etag)
                )
            )
        }
    }

    private func etag(for item: DashboardViewItem) -> String {
        "\(item.version)"
    }

    private func resolvedWorkspaceID() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE26ReportsError.noWorkspace
        }
        return workspaceID
    }

    private func responseData<T: Sendable>(
        _ operation: @Sendable () async throws -> T
    ) async throws -> Data {
        let capture = APIResponseCapture()
        _ = try await APIClient.capturing(capture) {
            try await operation()
        }
        guard let data = capture.data else {
            throw IPadE26ReportsError.unreadableResponse
        }
        return data
    }

    private func newReportRunBody(
        definitionID: String,
        format: String
    ) throws -> Components.Schemas.NewReportRun {
        let json = """
        {"definition_id": \(jsonString(definitionID)), \
        "format": \(jsonString(format)), \
        "parameters": {}}
        """
        guard let data = json.data(using: .utf8) else {
            throw IPadE26ReportsError.unreadableResponse
        }
        do {
            return try JSONDecoder().decode(Components.Schemas.NewReportRun.self, from: data)
        } catch {
            throw IPadE26ReportsError.unreadableResponse
        }
    }
}

private func jsonString(_ value: String) -> String {
    let encoder = JSONEncoder()
    guard
        let data = try? encoder.encode(value),
        let text = String(data: data, encoding: .utf8)
    else {
        return "\"\""
    }
    return text
}

private struct ReportDefinitionDTO: Decodable {
    let id: String
    let title: String
    let kind: String
    let formats: [String]

    var value: ReportDefinition {
        ReportDefinition(id: id, title: title, kind: kind, formats: formats)
    }
}

private struct ReportRunDTO: Decodable {
    let id: String
    let definitionId: String
    let status: String
    let format: String
    let sizeBytes: Int64?
    let createdAt: String

    var value: ReportRun {
        ReportRun(
            id: id,
            definitionID: definitionId,
            status: status,
            format: format,
            sizeBytes: sizeBytes,
            createdAt: createdAt
        )
    }
}

private struct DashboardViewDTO: Decodable {
    let id: String
    let name: String
    let isDefault: Bool
    let version: Int

    var value: DashboardViewItem {
        DashboardViewItem(
            id: id,
            name: name,
            isDefault: isDefault,
            version: version
        )
    }
}

private func makeReportsDecoder() -> JSONDecoder {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    return decoder
}

private func decodeObject<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = makeReportsDecoder()
    if let value = try? decoder.decode(type, from: data) {
        return value
    }
    let envelopes = ["report_run", "dashboard_view", "report_definition", "item", "data"]
    if let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
        for key in envelopes {
            guard
                let nested = root[key],
                JSONSerialization.isValidJSONObject(nested),
                let nestedData = try? JSONSerialization.data(withJSONObject: nested),
                let value = try? decoder.decode(type, from: nestedData)
            else { continue }
            return value
        }
    }
    throw IPadE26ReportsError.unreadableResponse
}

private func decodeList<T: Decodable>(
    _ type: T.Type,
    from data: Data,
    envelopes: [String]
) throws -> [T] {
    let decoder = makeReportsDecoder()
    if let values = try? decoder.decode([T].self, from: data) {
        return values
    }
    if let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
        for key in envelopes {
            guard
                let nested = root[key],
                JSONSerialization.isValidJSONObject(nested),
                let nestedData = try? JSONSerialization.data(withJSONObject: nested),
                let values = try? decoder.decode([T].self, from: nestedData)
            else { continue }
            return values
        }
    }
    throw IPadE26ReportsError.unreadableResponse
}
