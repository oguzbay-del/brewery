import Foundation

struct IPadE25YeastHarvest: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let harvestedAt: String?
    let volumeL: Double?
    let notes: String?
}

struct YeastHarvestCreateRequest: Sendable {
    let name: String
    let volumeL: Double?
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

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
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
        return try decodeYeast(YeastHarvestListDTO.self, from: data).harvests.map(\.model)
    }

    func create(_ request: YeastHarvestCreateRequest) async throws -> IPadE25YeastHarvest {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE25YeastError.noWorkspace
        }
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.yeast_harvest_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                name: request.name,
                                volume_l: request.volumeL,
                                notes: request.notes
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw IPadE25YeastError.unreadableResponse
        }
        return try decodeYeast(YeastHarvestDTO.self, from: data).model
    }
}

private func decodeYeast<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw IPadE25YeastError.unreadableResponse
    }
}

private struct YeastHarvestListDTO: Decodable {
    let harvests: [YeastHarvestDTO]
}

private struct YeastHarvestDTO: Decodable {
    let id: String
    let name: String
    let harvestedAt: String?
    let volumeL: Double?
    let notes: String?

    var model: IPadE25YeastHarvest {
        IPadE25YeastHarvest(
            id: id,
            name: name,
            harvestedAt: harvestedAt,
            volumeL: volumeL,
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
            name: request.name,
            harvestedAt: nil,
            volumeL: request.volumeL,
            notes: request.notes
        )
    }
}
#endif
