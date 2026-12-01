import Foundation

struct BatchStartRequest: Sendable {
    let recipeVersionID: String
    let name: String?
    let targetVolumeL: Double?
    let equipmentID: String?
    let notes: String?
}

struct BatchStartResult: Equatable, Sendable {
    let id: String
    let code: String
    let name: String
    let stage: String
    let targetVolumeL: Double?
}

struct ScalePreviewRequest: Sendable {
    let recipeVersionID: String
    let targetVolumeL: Double
}

struct ScaledLine: Equatable, Identifiable, Sendable {
    let id: String
    let group: String
    let name: String
    let amount: Double
    let unit: String
}

struct RecipeScaleResult: Equatable, Sendable {
    let batchVolumeL: Double
    let boilVolumeL: Double?
    let factor: Double
    let lines: [ScaledLine]
    let engineSummary: CalculationResult?
}

struct CalculationResult: Equatable, Sendable {
    let og: Double?
    let fg: Double?
    let abvPercent: Double?
    let ibu: Double?
    let colorSRM: Double?
    let engineVersion: String?
    let source: String?
}

protocol BatchStartService: Sendable {
    func start(_ request: BatchStartRequest) async throws -> BatchStartResult
}

protocol RecipeScaleService: Sendable {
    func preview(_ request: ScalePreviewRequest) async throws -> RecipeScaleResult
}

protocol RecipeCalculationService: Sendable {
    func calculate(recipeVersionID: String) async throws -> CalculationResult
}

enum ProductScreenServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveBatchStartService: BatchStartService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func start(_ request: BatchStartRequest) async throws -> BatchStartResult {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.withHeaders(idempotencyKey: UUID().uuidString.lowercased()) {
            try await APIClient.capturing(capture) {
                try await api.client.batch_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        body: .json(
                            .init(
                                equipment_id: request.equipmentID,
                                name: request.name,
                                notes: request.notes,
                                recipe_version_id: request.recipeVersionID,
                                target_volume_l: request.targetVolumeL
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(BatchStartDTO.self, from: data).result
    }
}

struct LiveRecipeScaleService: RecipeScaleService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func preview(_ request: ScalePreviewRequest) async throws -> RecipeScaleResult {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.recipe_version_scale(
                .init(
                    path: .init(workspace_id: workspaceID, id: request.recipeVersionID),
                    body: .json(
                        .init(
                            batch_volume_l: request.targetVolumeL,
                            calculate: true,
                            factor: nil
                        )
                    )
                )
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(ScalePreviewDTO.self, from: data).result
    }
}

struct LiveRecipeCalculationService: RecipeCalculationService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func calculate(recipeVersionID: String) async throws -> CalculationResult {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.recipe_version_calculate(
                .init(path: .init(workspace_id: workspaceID, id: recipeVersionID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(CalculationDTO.self, from: data).result
    }
}

private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw ProductScreenServiceError.unreadableResponse
    }
}

private struct BatchStartDTO: Decodable {
    let id: String
    let code: String
    let name: String
    let stage: String
    let targetVolumeL: Double?

    var result: BatchStartResult {
        .init(id: id, code: code, name: name, stage: stage, targetVolumeL: targetVolumeL)
    }
}

private struct CalculationDTO: Decodable {
    let ogSg: Double?
    let fgSg: Double?
    let abvPct: Double?
    let ibu: Double?
    let colorSrm: Double?
    let engineVersion: String?
    let source: String?

    var result: CalculationResult {
        .init(
            og: ogSg,
            fg: fgSg,
            abvPercent: abvPct,
            ibu: ibu,
            colorSRM: colorSrm,
            engineVersion: engineVersion,
            source: source
        )
    }
}

private struct ScalePreviewDTO: Decodable {
    struct Line: Decodable {
        let name: String
        let amountKg: Double?
        let amountL: Double?
        let amountG: Double?
    }

    let batchVolumeL: Double
    let boilVolumeL: Double?
    let factor: Double
    let fermentables: [Line]
    let hops: [Line]
    let yeasts: [Line]
    let miscs: [Line]
    let waterAdditions: [Line]
    let summary: CalculationDTO?

    var result: RecipeScaleResult {
        let groups: [(String, [Line])] = [
            ("fermentables", fermentables),
            ("hops", hops),
            ("yeasts", yeasts),
            ("miscs", miscs),
            ("water", waterAdditions),
        ]
        let lines = groups.flatMap { group, items in
            items.enumerated().compactMap { index, item in
                let amount: (Double, String)?
                if let amountKg = item.amountKg {
                    amount = (amountKg, "kg")
                } else if let amountL = item.amountL {
                    amount = (amountL, "L")
                } else if let amountG = item.amountG {
                    amount = (amountG, "g")
                } else {
                    amount = nil
                }
                guard let amount else { return nil }
                return ScaledLine(
                    id: "\(group)-\(index)",
                    group: group,
                    name: item.name,
                    amount: amount.0,
                    unit: amount.1
                )
            }
        }
        return .init(
            batchVolumeL: batchVolumeL,
            boilVolumeL: boilVolumeL,
            factor: factor,
            lines: lines,
            engineSummary: summary?.result
        )
    }
}

#if DEBUG
struct FixtureBatchStartService: BatchStartService {
    let result: BatchStartResult

    func start(_: BatchStartRequest) async throws -> BatchStartResult {
        result
    }
}

struct FixtureRecipeScaleService: RecipeScaleService {
    let result: RecipeScaleResult

    func preview(_: ScalePreviewRequest) async throws -> RecipeScaleResult {
        result
    }
}

struct FixtureRecipeCalculationService: RecipeCalculationService {
    let result: CalculationResult

    func calculate(recipeVersionID _: String) async throws -> CalculationResult {
        result
    }
}
#endif
