import Foundation

struct BatchStartRequest: Sendable {
    let recipeVersionID: String
    let name: String?
    let targetVolumeL: Double?
    let equipmentID: String?
    let notes: String?

    /// Make a request.
    ///
    /// Only `recipeVersionID` is required. The server computes all values. Set
    /// `name`, `targetVolumeL` and `equipmentID` only when a value exists. A nil
    /// field is not sent.
    init(
        recipeVersionID: String,
        name: String? = nil,
        targetVolumeL: Double? = nil,
        equipmentID: String? = nil,
        notes: String? = nil
    ) {
        self.recipeVersionID = recipeVersionID
        self.name = name
        self.targetVolumeL = targetVolumeL
        self.equipmentID = equipmentID
        self.notes = notes
    }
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

struct CalculationExplanation: Equatable, Sendable {
    let engineVersion: String
    let schemaVersion: Int
    let source: String
    let metrics: [CalculationExplanationMetric]
}

struct CalculationExplanationMetric: Equatable, Identifiable, Sendable {
    let id: String
    let value: Double
    let unit: String
    let formula: String
    let docRef: String?
    let inputs: [CalculationExplanationInput]
    let steps: [CalculationExplanationStep]
    let warnings: [String]
}

struct CalculationExplanationInput: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let value: Double
    let unit: String
    let origin: String
}

struct CalculationExplanationStep: Equatable, Identifiable, Sendable {
    let id: String
    let label: String
    let value: Double
    let unit: String
    let contributions: [CalculationExplanationContribution]
}

struct CalculationExplanationContribution: Equatable, Identifiable, Sendable {
    let id: String
    let ref: String
    let value: Double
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

protocol RecipeCalculationExplanationService: Sendable {
    func explain(recipeVersionID: String) async throws -> CalculationExplanation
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
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.batch_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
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

struct LiveRecipeCalculationExplanationService: RecipeCalculationExplanationService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func explain(recipeVersionID: String) async throws -> CalculationExplanation {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.recipe_version_calculation_explain(
                .init(path: .init(workspace_id: workspaceID, id: recipeVersionID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(CalculationExplanationDTO.self, from: data).result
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

private struct CalculationExplanationDTO: Decodable {
    let engineVersion: String
    let schemaVersion: Int
    let source: String
    let metrics: [Metric]

    struct Metric: Decodable {
        let metric: String
        let value: Double
        let unit: String
        let formula: FormulaRef
        let inputs: [Input]
        let steps: [Step]
        let warnings: [String]
    }

    struct FormulaRef: Decodable {
        let id: String
        let version: String
        let docRef: String?
    }

    struct Input: Decodable {
        let name: String
        let value: Double
        let unit: String
        let origin: String
    }

    struct Step: Decodable {
        let label: String
        let value: Double
        let unit: String
        let contributions: [Contribution]
    }

    struct Contribution: Decodable {
        let ref: String
        let value: Double
    }

    var result: CalculationExplanation {
        CalculationExplanation(
            engineVersion: engineVersion,
            schemaVersion: schemaVersion,
            source: source,
            metrics: metrics.map(\.model)
        )
    }
}

private extension CalculationExplanationDTO.Metric {
    var model: CalculationExplanationMetric {
        CalculationExplanationMetric(
            id: metric,
            value: value,
            unit: unit,
            formula: "\(formula.id)@\(formula.version)",
            docRef: formula.docRef,
            inputs: inputs.enumerated().map { index, item in
                CalculationExplanationInput(
                    id: "\(index)-\(item.name)",
                    name: item.name,
                    value: item.value,
                    unit: item.unit,
                    origin: item.origin
                )
            },
            steps: steps.enumerated().map { index, item in
                CalculationExplanationStep(
                    id: "\(index)-\(item.label)",
                    label: item.label,
                    value: item.value,
                    unit: item.unit,
                    contributions: item.contributions.enumerated().map { cIndex, part in
                        CalculationExplanationContribution(
                            id: "\(cIndex)-\(part.ref)",
                            ref: part.ref,
                            value: part.value
                        )
                    }
                )
            },
            warnings: warnings
        )
    }
}

private struct ScalePreviewDTO: Decodable {
    struct Line: Decodable {
        let name: String?
        let agent: String?
        let amountKg: Double?
        let amountL: Double?
        let amountG: Double?
        let amount: Double?
        let isLiquid: Bool?
        let totalCellsBillion: Double?
        let viableCellsBillion: Double?
        let packs: Double?

        func displayValues() -> [(amount: Double, unit: String)] {
            if let amountKg { return [(amountKg, "kg")] }
            if let amountL { return [(amountL, "L")] }
            if let amountG { return [(amountG, "g")] }
            if let amount { return [(amount, isLiquid == true ? "L" : "kg")] }

            var values: [(amount: Double, unit: String)] = []
            if let packs { values.append((packs, "pack")) }
            if let viableCellsBillion { values.append((viableCellsBillion, "billion viable cells")) }
            if let totalCellsBillion { values.append((totalCellsBillion, "billion cells")) }
            return values
        }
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
            items.enumerated().flatMap { index, item in
                let values = item.displayValues()
                return values.enumerated().map { valueIndex, value in
                    ScaledLine(
                        id: "\(group)-\(index)-\(valueIndex)",
                        group: group,
                        name: item.name ?? item.agent ?? group,
                        amount: value.amount,
                        unit: value.unit
                    )
                }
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

struct FixtureCalculationExplanationService: RecipeCalculationExplanationService {
    let result: CalculationExplanation

    func explain(recipeVersionID _: String) async throws -> CalculationExplanation {
        result
    }
}
#endif
