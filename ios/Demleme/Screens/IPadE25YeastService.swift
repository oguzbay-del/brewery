import Foundation

struct IPadE25YeastHarvest: Identifiable, Equatable, Sendable {
    let id: String
    let batchID: String
    let generation: Int
    let amountMl: Double
    let harvestedAt: Date
    let viabilityPct: Double?
    let notes: String?
}

struct YeastHarvestCreateRequest: Equatable, Sendable {
    let batchID: String
    let harvestedAt: Date
    let amountMl: Double
    let sourceGeneration: Int
    let viabilityPct: Double?
    let notes: String?
}

enum IPadE25YeastError: Error, Equatable, Sendable {
    case noWorkspace
    case signInRequired
    case permissionDenied
    case notFound
    case failed(requestID: String?)
    case unreadableResponse
}

protocol YeastHarvestService: Sendable {
    func list() async throws -> [IPadE25YeastHarvest]
    func create(_ request: YeastHarvestCreateRequest) async throws -> IPadE25YeastHarvest
}

struct LiveYeastHarvestService: YeastHarvestService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func list() async throws -> [IPadE25YeastHarvest] {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE25YeastError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.yeast_harvest_list(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw IPadE25YeastError.unreadableResponse
        }
        return try decodeYeast(YeastHarvestListDTO.self, from: data).items.map(\.model)
    }

    func create(_ request: YeastHarvestCreateRequest) async throws -> IPadE25YeastHarvest {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE25YeastError.noWorkspace
        }
        let body = Components.Schemas.NewYeastHarvest(
            amount_ml: request.amountMl,
            harvested_at: request.harvestedAt,
            notes: request.notes,
            source_generation: Int32(clamping: request.sourceGeneration),
            viability_pct: request.viabilityPct
        )
        let signature = try RetryKeys.Signature(
            operation: "yeast_harvest_create",
            workspaceID: workspaceID,
            ids: ["batch_id": request.batchID],
            body: body
        )
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.yeast_harvest_create(
                        .init(
                            path: .init(workspace_id: workspaceID, batch_id: request.batchID),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output, let data = capture.data else {
                throw IPadE25YeastError.unreadableResponse
            }
            return data
        }
        return try decodeYeast(YeastHarvestDTO.self, from: data).model
    }
}

private func decodeYeast<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    decoder.dateDecodingStrategy = .custom { decoder in
        let text = try decoder.singleValueContainer().decode(String.self)
        let plain = ISO8601DateFormatter()
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = plain.date(from: text) ?? fractional.date(from: text) else {
            throw DecodingError.dataCorrupted(
                .init(codingPath: decoder.codingPath, debugDescription: "bad date")
            )
        }
        return date
    }
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw IPadE25YeastError.unreadableResponse
    }
}

private struct YeastHarvestListDTO: Decodable {
    let items: [YeastHarvestDTO]
}

private struct YeastHarvestDTO: Decodable {
    let id: String
    let batchId: String
    let generation: Int
    let amountMl: Double
    let harvestedAt: Date
    let viabilityPct: Double?
    let notes: String?

    var model: IPadE25YeastHarvest {
        IPadE25YeastHarvest(
            id: id,
            batchID: batchId,
            generation: generation,
            amountMl: amountMl,
            harvestedAt: harvestedAt,
            viabilityPct: viabilityPct,
            notes: notes
        )
    }
}

#if DEBUG
struct FixtureYeastHarvestService: YeastHarvestService {
    var harvests: [IPadE25YeastHarvest] = []
    var failure: IPadE25YeastError?
    var createResult: IPadE25YeastHarvest?

    func list() async throws -> [IPadE25YeastHarvest] {
        if let failure {
            throw failure
        }
        return harvests
    }

    func create(_ request: YeastHarvestCreateRequest) async throws -> IPadE25YeastHarvest {
        if let failure {
            throw failure
        }
        return createResult ?? IPadE25YeastHarvest(
            id: "new",
            batchID: request.batchID,
            generation: request.sourceGeneration + 1,
            amountMl: request.amountMl,
            harvestedAt: request.harvestedAt,
            viabilityPct: request.viabilityPct,
            notes: request.notes
        )
    }
}
#endif
