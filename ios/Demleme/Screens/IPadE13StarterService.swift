import Foundation

/// One yeast of the library for the starter form.
struct IPadE13Yeast: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let manufacturer: String?
    /// True when the library has no usable cell count (absent, or 0 or less). The user then reads
    /// the count from the package.
    var needsCells = false

    var label: String {
        guard let manufacturer, !manufacturer.isEmpty else { return name }
        return "\(name) · \(manufacturer)"
    }
}

/// The inputs of `yeast_starter_calculate`. Without a recipe the server needs the volume, the
/// gravity and the target cells.
struct IPadE13StarterRequest: Equatable, Sendable {
    let yeastID: String
    let packs: Int
    /// `yyyy-MM-dd`.
    let packagedOn: String
    let method: Components.Schemas.StarterMethod
    let volumeL: Double
    let ogSG: Double
    let targetCellsBillion: Double
    /// Only for a yeast without a cell count in the library.
    var cellsPerPackBillion: Double?
}

struct IPadE13StarterStep: Equatable, Sendable {
    let volumeL: Double
    let dmeG: Double
    let cellsBillion: Double
}

/// The starter plan as the server sends it.
struct IPadE13StarterPlan: Equatable, Sendable {
    let viabilityPct: Double
    let requiredCellsBillion: Double
    let totalDmeG: Double
    let steps: [IPadE13StarterStep]
    let warnings: [String]
}

enum IPadE13StarterServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    /// `422` `yeast_cells_missing`: the library has no cell count for this yeast.
    case noCellCount
}

protocol IPadE13StarterService: Sendable {
    /// All library yeasts whose name contains `query`.
    func yeasts(query: String) async throws -> [IPadE13Yeast]
    func calculate(_ request: IPadE13StarterRequest) async throws -> IPadE13StarterPlan
}

/// `ingredient_list` (kind `yeast`) and `yeast_starter_calculate`. The server calculates the
/// viability, the cells and the steps.
struct LiveIPadE13StarterService: IPadE13StarterService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    /// Reads every page (`next_cursor`): the library has more yeasts than one page.
    func yeasts(query: String) async throws -> [IPadE13Yeast] {
        let workspaceID = try await requireWorkspace()
        var result: [IPadE13Yeast] = []
        var cursor: String?
        var seen: Set<String> = []
        repeat {
            let page = try await yeastPage(workspaceID: workspaceID, query: query, cursor: cursor)
            result += page.items
            cursor = page.nextCursor
        } while cursor.map { seen.insert($0).inserted } ?? false
        return result
    }

    private func yeastPage(
        workspaceID: String,
        query: String,
        cursor: String?
    ) async throws -> (items: [IPadE13Yeast], nextCursor: String?) {
        var request = Operations.ingredient_list.Input.Query()
        request.kind = "yeast"
        request.limit = 200
        request.q = query.isEmpty ? nil : query
        request.cursor = cursor
        let requestQuery = request
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            let output = try await api.client.ingredient_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let data = response.data,
              let page = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = page["items"] as? [[String: Any]]
        else { throw IPadE13StarterServiceError.unreadableResponse }
        let yeasts = items.compactMap { item -> IPadE13Yeast? in
            guard let id = item["id"] as? String, let name = item["name"] as? String else { return nil }
            let detail = item["detail"] as? [String: Any]
            let cells = detail?["total_cells_billion"] as? Double ?? 0
            return IPadE13Yeast(
                id: id,
                name: name,
                manufacturer: item["manufacturer"] as? String,
                needsCells: cells <= 0
            )
        }
        return (yeasts, page["next_cursor"] as? String)
    }

    func calculate(_ request: IPadE13StarterRequest) async throws -> IPadE13StarterPlan {
        let workspaceID = try await requireWorkspace()
        let body = Components.Schemas.YeastStarterRequest(
            cells_per_pack_billion: request.cellsPerPackBillion,
            method: request.method,
            og_sg: request.ogSG,
            packaged_on: request.packagedOn,
            quantity: Int32(clamping: request.packs),
            target_cells_billion: request.targetCellsBillion,
            volume_l: request.volumeL,
            yeast_id: request.yeastID
        )
        let plan = try await send(body, workspaceID: workspaceID)
        return IPadE13StarterPlan(
            viabilityPct: plan.viability_pct,
            requiredCellsBillion: plan.required_cells_billion,
            totalDmeG: plan.total_dme_g,
            steps: plan.steps.map {
                IPadE13StarterStep(volumeL: $0.volume_l, dmeG: $0.dme_g, cellsBillion: $0.expected_cells_billion)
            },
            warnings: plan.warnings
        )
    }

    private func send(
        _ body: Components.Schemas.YeastStarterRequest,
        workspaceID: String
    ) async throws -> Components.Schemas.YeastStarterPlan {
        let response = APIResponseCapture()
        do {
            return try await APIClient.capturing(response) {
                let output = try await api.client.yeast_starter_calculate(
                    .init(path: .init(workspace_id: workspaceID), body: .json(body))
                )
                guard case let .ok(ok) = output else { throw IPadE13StarterServiceError.unreadableResponse }
                return try ok.body.json
            }
        } catch {
            guard Self.hasCode("yeast_cells_missing", in: response.errorBody) else { throw error }
            throw IPadE13StarterServiceError.noCellCount
        }
    }

    private static func hasCode(_ code: String, in body: Data?) -> Bool {
        guard let body,
              let problem = try? JSONSerialization.jsonObject(with: body) as? [String: Any],
              let errors = problem["errors"] as? [[String: Any]]
        else { return false }
        return errors.contains { $0["code"] as? String == code }
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE13StarterServiceError.noWorkspace
        }
        return workspaceID
    }
}
