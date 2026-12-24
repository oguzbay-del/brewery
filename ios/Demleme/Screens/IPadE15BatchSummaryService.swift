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
    /// Stage of the batch, as the server sent it.
    var stage: String?
    /// Version of the batch. It is the `If-Match` value of a write.
    var version: Int?
    var tastingNote: String?
    /// The recipe of the batch and the version that it was brewed from.
    var recipeID: String?
    var recipeVersionID: String?

    var isEmpty: Bool {
        metrics.isEmpty && steps == nil && stage == nil
    }
}

/// Answer of a stock deduction of one batch.
struct IPadE15Deduction: Equatable, Sendable {
    struct Movement: Equatable, Sendable {
        let id: String
        let lotID: String
        /// Signed difference in the unit of the lot.
        let quantity: Double
    }

    struct Skipped: Equatable, Sendable {
        /// `no_ingredient`, `no_lot`, `unit_mismatch` or `already_deducted`.
        let reason: String
        let amount: Double
    }

    struct NegativeStock: Equatable, Sendable {
        let ingredientName: String
        let quantity: Double
    }

    let movements: [Movement]
    let skipped: [Skipped]
    let warnings: [NegativeStock]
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
    func transition(batchID: String, toStage: String, version: Int) async throws -> IPadE15BatchSummary
    func deductStock(batchID: String) async throws -> IPadE15Deduction
    func saveTastingNote(_ note: String, batchID: String, version: Int) async throws -> IPadE15BatchSummary
    /// True when the stock module is on and writable.
    func stockModuleOn() async throws -> Bool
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
        // The PUT replaces the whole record: without the stored note the server erases it.
        let notes = try await storedNote(input, workspaceID: workspaceID, batchID: batchID)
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
                    body: .json(.init(actual_amount_kg: input.amountKg, notes: notes))
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try await summary(batchID: batchID)
    }

    func transition(batchID: String, toStage: String, version: Int) async throws -> IPadE15BatchSummary {
        let workspaceID = try await requireWorkspace()
        // The generated header parameter percent-encodes the ETag, so the raw value also goes
        // through `withHeaders`.
        let etag = "\"\(version)\""
        let output = try await APIClient.withHeaders(idempotencyKey: UUID().uuidString, ifMatch: etag) {
            try await api.client.batch_transition(
                .init(
                    path: .init(workspace_id: workspaceID, id: batchID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .json(.init(to_stage: toStage))
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try await summary(batchID: batchID)
    }

    func deductStock(batchID: String) async throws -> IPadE15Deduction {
        let workspaceID = try await requireWorkspace()
        // A new key for each call: the server deducts only what the earlier calls did not deduct.
        // A kept key would give the old answer after the user recorded more actual amounts.
        let key = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: key) {
            try await api.client.stock_deduct(
                .init(
                    path: .init(workspace_id: workspaceID, id: batchID),
                    headers: .init(Idempotency_hyphen_Key: key)
                )
            )
        }
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        let result = try ok.body.json
        return IPadE15Deduction(
            movements: result.movements.map { .init(id: $0.id, lotID: $0.lot_id, quantity: $0.quantity) },
            skipped: result.skipped.map { .init(reason: $0.reason, amount: $0.amount) },
            warnings: result.warnings.map { .init(ingredientName: $0.ingredient_name, quantity: $0.quantity) }
        )
    }

    func saveTastingNote(_ note: String, batchID: String, version: Int) async throws -> IPadE15BatchSummary {
        let workspaceID = try await requireWorkspace()
        let etag = "\"\(version)\""
        let output = try await APIClient.withHeaders(ifMatch: etag) {
            try await api.client.batch_update(
                .init(
                    path: .init(workspace_id: workspaceID, id: batchID),
                    headers: .init(If_hyphen_Match: etag),
                    body: .application_merge_hyphen_patch_plus_json(.init(tasting_note: note))
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try await summary(batchID: batchID)
    }

    func stockModuleOn() async throws -> Bool {
        let modules = try await LiveModulesService(api: api, workspace: workspace).loadModules() ?? []
        return ModuleAccess.resolve("stock", in: modules) == .on
    }
}

private extension LiveIPadE15BatchSummaryService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE15BatchSummaryServiceError.noWorkspace
        }
        return workspaceID
    }

    /// The note of the actual amount that the server has for this line (`batchactual_list`).
    func storedNote(_ input: IPadE15ActualInput, workspaceID: String, batchID: String) async throws -> String? {
        let data = try await capture {
            let output = try await api.client.batchactual_list(
                .init(path: .init(workspace_id: workspaceID, id: batchID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let page = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = page["items"] as? [[String: Any]]
        else { return nil }
        let line = items.first { item in
            item["line_kind"] as? String == input.lineKind
                && (item["line_id"] as? String)?.caseInsensitiveCompare(input.lineID) == .orderedSame
        }
        return line?["notes"] as? String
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

/// The `batch` object of the `batch_summary` response.
struct IPadE15SummaryBatch: Decodable, Sendable {
    let code: String?
    let id: String?
    let stage: String?
    let version: Int?
    let tastingNote: String?
    let recipeID: String?
    let recipeVersionID: String?

    enum CodingKeys: String, CodingKey {
        case code, id, stage, version
        case tastingNote = "tasting_note"
        case recipeID = "recipe_id"
        case recipeVersionID = "recipe_version_id"
    }
}

/// The `batch_summary` response. The OpenAPI schema of the response is an open object, so the
/// generated type has no fields. This type has the documented keys: `batch`, `plan`, `actual`,
/// `difference` and `steps`. A key that is missing or null stays empty. The client shows
/// the server values as they are.
struct IPadE15BatchSummaryResponse: Decodable, Sendable {
    struct Steps: Decodable, Sendable {
        let done: Int?
        let total: Int?
    }

    private struct MetricRow {
        let id: String
        let unit: String
        let path: KeyPath<IPadE15BatchSummaryMetrics, Double?>
    }

    let batch: IPadE15SummaryBatch?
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
            steps: stepCounts,
            stage: batch?.stage,
            version: batch?.version,
            tastingNote: batch?.tastingNote,
            recipeID: batch?.recipeID,
            recipeVersionID: batch?.recipeVersionID
        )
    }
}
