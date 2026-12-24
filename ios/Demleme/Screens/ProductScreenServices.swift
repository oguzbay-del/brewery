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

/// Target data from scan resolve. The label information view shows these
/// fields only. Legal label metadata is not part of this value.
struct ScanTarget: Equatable, Sendable {
    let kind: String
    let code: String
    let name: String?
    let stage: String?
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

protocol ScanResolveService: Sendable {
    func resolve(code: String) async throws -> ScanTarget
}

enum ProductScreenServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// E48 account summary values. Account identity and deletion are a protected
/// owner area, so this type carries display data only.
struct AccountSummary: Equatable, Sendable {
    let displayName: String
    let workspaceName: String
    let mode: String
    let region: String
    let signInMethods: [String]
    let passkeyCount: Int
}

protocol AccountSummaryService: Sendable {
    func load() async throws -> AccountSummary
}

/// Display-only account summary. It performs no account mutation.
struct PlaceholderAccountSummaryService: AccountSummaryService {
    func load() async throws -> AccountSummary {
        AccountSummary(
            displayName: "—",
            workspaceName: "—",
            mode: "—",
            region: "—",
            signInMethods: [],
            passkeyCount: 0
        )
    }
}

struct LiveBatchStartService: BatchStartService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func start(_ request: BatchStartRequest) async throws -> BatchStartResult {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let body = Components.Schemas.NewBatch(
            equipment_id: request.equipmentID,
            name: request.name,
            notes: request.notes,
            recipe_version_id: request.recipeVersionID,
            target_volume_l: request.targetVolumeL
        )
        let signature = try RetryKeys.Signature(operation: "batch_create", workspaceID: workspaceID, body: body)
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.batch_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output, let data = capture.data else {
                throw ProductScreenServiceError.unreadableResponse
            }
            return data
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

struct LiveScanResolveService: ScanResolveService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func resolve(code: String) async throws -> ScanTarget {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.scan_resolve(
                .init(path: .init(workspace_id: workspaceID), body: .json(.init(code: code)))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(ScanResolveDTO.self, from: data).target
    }
}

func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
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

private struct ScanResolveDTO: Decodable {
    struct Container: Decodable {
        let packageTypeName: String?
        let status: String?
    }

    let kind: String
    let label: String
    let container: Container?

    var target: ScanTarget {
        .init(kind: kind, code: label, name: container?.packageTypeName, stage: container?.status)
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

struct FixtureScanResolveService: ScanResolveService {
    let target: ScanTarget

    func resolve(code _: String) async throws -> ScanTarget {
        target
    }
}

struct FixtureAccountSummaryService: AccountSummaryService {
    let summary: AccountSummary

    func load() async throws -> AccountSummary {
        summary
    }
}
#endif
