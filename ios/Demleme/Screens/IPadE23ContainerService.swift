import Foundation

struct KegSummary: Identifiable, Equatable, Sendable {
    let id: String
    let code: String
    let name: String
    let status: String
    let capacityL: Double?
}

struct KegDetail: Equatable, Sendable {
    let id: String
    let code: String
    let name: String
    let status: String
    let capacityL: Double?
    let currentVolumeL: Double?
    let batchID: String?
    let batchCode: String?
    let filledAt: String?
    let retiredAt: String?
}

struct KegCreateRequest: Sendable {
    let code: String?
    let name: String
    let capacityL: Double?
}

struct KegFillRequest: Sendable {
    let batchID: String
    let volumeL: Double?
    let note: String?
}

struct KegLabel: Equatable, Sendable {
    let id: String
    let code: String
    let qrPayload: String
}

enum KegServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

protocol KegService: Sendable {
    func list() async throws -> [KegSummary]
    func create(_ request: KegCreateRequest) async throws -> KegSummary
    func get(id: String) async throws -> KegDetail
    func fill(id: String, request: KegFillRequest) async throws -> KegDetail
    func retire(id: String) async throws -> KegDetail
    func printLabel(id: String) async throws -> KegLabel
}

struct LiveKegService: KegService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func list() async throws -> [KegSummary] {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        _ = try await APIClient.capturing(capture) {
            try await api.client.container_list(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        return try decode(KegListDTO.self, from: capture).result
    }

    func create(_ request: KegCreateRequest) async throws -> KegSummary {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        _ = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.container_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                capacity_l: request.capacityL,
                                code: request.code,
                                name: request.name
                            )
                        )
                    )
                )
            }
        }
        return try decode(KegSummaryDTO.self, from: capture).result
    }

    func get(id: String) async throws -> KegDetail {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        _ = try await APIClient.capturing(capture) {
            try await api.client.container_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
        }
        return try decode(KegDetailDTO.self, from: capture).result
    }

    func fill(id: String, request: KegFillRequest) async throws -> KegDetail {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        _ = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.container_fill(
                    .init(
                        path: .init(workspace_id: workspaceID, id: id),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                batch_id: request.batchID,
                                note: request.note,
                                volume_l: request.volumeL
                            )
                        )
                    )
                )
            }
        }
        return try decode(KegDetailDTO.self, from: capture).result
    }

    func retire(id: String) async throws -> KegDetail {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        _ = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.container_retire(
                    .init(
                        path: .init(workspace_id: workspaceID, id: id),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey)
                    )
                )
            }
        }
        return try decode(KegDetailDTO.self, from: capture).result
    }

    func printLabel(id: String) async throws -> KegLabel {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        _ = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.label_print(
                    .init(
                        path: .init(workspace_id: workspaceID, id: id),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey)
                    )
                )
            }
        }
        return try decode(KegLabelDTO.self, from: capture).result
    }

    private func workspaceID() async throws -> String {
        guard let id = try await workspace.workspaceID() else {
            throw KegServiceError.noWorkspace
        }
        return id
    }

    private func decode<T: Decodable>(
        _ type: T.Type,
        from capture: APIResponseCapture
    ) throws -> T {
        guard let data = capture.data else {
            throw KegServiceError.unreadableResponse
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw KegServiceError.unreadableResponse
        }
    }
}

private struct KegSummaryDTO: Decodable {
    let id: String
    let code: String
    let name: String
    let status: String
    let capacityL: Double?

    var result: KegSummary {
        .init(id: id, code: code, name: name, status: status, capacityL: capacityL)
    }
}

private struct KegListDTO: Decodable {
    let items: [KegSummaryDTO]

    enum CodingKeys: String, CodingKey {
        case items
        case containers
    }

    init(from decoder: Decoder) throws {
        if let array = try? decoder.singleValueContainer().decode([KegSummaryDTO].self) {
            items = array
            return
        }
        let container = try decoder.container(keyedBy: CodingKeys.self)
        if let items = try container.decodeIfPresent([KegSummaryDTO].self, forKey: .items) {
            self.items = items
        } else if let containers = try container.decodeIfPresent(
            [KegSummaryDTO].self,
            forKey: .containers
        ) {
            self.items = containers
        } else {
            self.items = []
        }
    }

    var result: [KegSummary] {
        items.map(\.result)
    }
}

private struct KegDetailDTO: Decodable {
    let id: String
    let code: String
    let name: String
    let status: String
    let capacityL: Double?
    let currentVolumeL: Double?
    let batchID: String?
    let batchCode: String?
    let filledAt: String?
    let retiredAt: String?

    var result: KegDetail {
        .init(
            id: id,
            code: code,
            name: name,
            status: status,
            capacityL: capacityL,
            currentVolumeL: currentVolumeL,
            batchID: batchID,
            batchCode: batchCode,
            filledAt: filledAt,
            retiredAt: retiredAt
        )
    }
}

private struct KegLabelDTO: Decodable {
    let id: String
    let code: String
    let qrPayload: String

    var result: KegLabel {
        .init(id: id, code: code, qrPayload: qrPayload)
    }
}
