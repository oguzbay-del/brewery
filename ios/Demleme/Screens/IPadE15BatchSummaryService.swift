import Foundation

// Screen E15 (pane-bs): batch summary. The server calculates every value.
// The client sends one actual amount and shows the new response. This file has no formula.

/// One metric of the batch summary: plan, actual and difference, as the server sent them.
struct IPadE15Metric: Equatable, Identifiable, Sendable {
    /// Server key of the metric (`og_sg`, `fg_sg`, `abv_pct`, `volume_l`).
    let id: String
    let planned: Double?
    let actual: Double?
    /// Server value of `difference`. The client does not calculate it.
    let difference: Double?
    /// Catalog unit code. The server sends the value in this unit; the client does not convert it.
    let unitCode: String
}

/// Step counts from the `steps` object of the response.
struct IPadE15Steps: Equatable, Sendable {
    let done: Int
    let total: Int
}

/// Batch summary response of one batch.
struct IPadE15BatchSummary: Equatable, Sendable {
    let batchID: String
    let title: String
    let metrics: [IPadE15Metric]
    let steps: IPadE15Steps?

    var isEmpty: Bool {
        metrics.isEmpty && steps == nil
    }
}

/// Actual amount of one recipe line. The client sends the amount and shows the new server response.
struct IPadE15ActualInput: Equatable, Sendable {
    /// `fermentable`, `hop`, `yeast`, `misc` or `water_addition`.
    let lineKind: String
    let lineID: String
    let amountKg: Double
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
        return try IPadE15BatchSummaryResponse.decode(data, batchID: batchID)
    }

    func saveActual(_ input: IPadE15ActualInput, batchID: String) async throws -> IPadE15BatchSummary {
        let workspaceID = try await requireWorkspace()
        let idempotencyKey = UUID().uuidString
        // Generated from `PUT /v1/workspaces/{workspace_id}/batches/{id}/actuals/{line_kind}/{line_id}`.
        // The server writes the amount. Then the client loads the summary again.
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await api.client.batchactual_put(
                .init(
                    path: .init(
                        workspace_id: workspaceID,
                        id: batchID,
                        line_kind: input.lineKind,
                        line_id: input.lineID
                    ),
                    body: .json(.init(actual_amount_kg: input.amountKg))
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try await summary(batchID: batchID)
    }
}

private extension LiveIPadE15BatchSummaryService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE15BatchSummaryServiceError.noWorkspace
        }
        return workspaceID
    }

    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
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

struct IPadE15BatchSummaryMetrics: Decodable, Sendable {
    let ogSg: Double?
    let fgSg: Double?
    let abvPct: Double?
    let volumeL: Double?

    enum CodingKeys: String, CodingKey {
        case ogSg = "og_sg"
        case fgSg = "fg_sg"
        case abvPct = "abv_pct"
        case volumeL = "volume_l"
    }
}

/// The `batch_summary` response. The OpenAPI schema of the response is an open object, so the
/// generated type has no fields. This type has the documented keys: `batch`, `plan`, `actual`,
/// `difference` and `steps`. A key that is missing or null stays empty. The client shows
/// the server values as they are.
struct IPadE15BatchSummaryResponse: Decodable, Sendable {
    struct Batch: Decodable, Sendable {
        let code: String?
        let id: String?
    }

    struct Steps: Decodable, Sendable {
        let done: Int?
        let total: Int?
    }

    private struct MetricRow {
        let id: String
        let unit: String
        let path: KeyPath<IPadE15BatchSummaryMetrics, Double?>
    }

    let batch: Batch?
    let plan: IPadE15BatchSummaryMetrics?
    let actual: IPadE15BatchSummaryMetrics?
    let difference: IPadE15BatchSummaryMetrics?
    let steps: Steps?

    static func decode(_ data: Data, batchID: String) throws -> IPadE15BatchSummary {
        guard let response = try? JSONDecoder().decode(Self.self, from: data) else {
            throw IPadE15BatchSummaryServiceError.unreadableResponse
        }
        return response.summary(batchID: batchID)
    }

    func summary(batchID: String) -> IPadE15BatchSummary {
        let rows: [MetricRow] = [
            MetricRow(id: "og_sg", unit: "sg", path: \.ogSg),
            MetricRow(id: "fg_sg", unit: "sg", path: \.fgSg),
            MetricRow(id: "abv_pct", unit: "pct", path: \.abvPct),
            MetricRow(id: "volume_l", unit: "l", path: \.volumeL)
        ]
        let metrics = rows.compactMap { row -> IPadE15Metric? in
            let id = row.id
            let unit = row.unit
            let path = row.path
            let planned = plan?[keyPath: path]
            let actualValue = actual?[keyPath: path]
            let differenceValue = difference?[keyPath: path]
            if planned == nil, actualValue == nil, differenceValue == nil { return nil }
            return IPadE15Metric(
                id: id,
                planned: planned,
                actual: actualValue,
                difference: differenceValue,
                unitCode: unit
            )
        }
        var stepCounts: IPadE15Steps?
        if let done = steps?.done, let total = steps?.total, total > 0 {
            stepCounts = IPadE15Steps(done: done, total: total)
        }
        let code = batch?.code?.trimmingCharacters(in: .whitespacesAndNewlines)
        return IPadE15BatchSummary(
            batchID: batchID,
            title: (code?.isEmpty == false ? code : nil) ?? batchID,
            metrics: metrics,
            steps: stepCounts
        )
    }
}
