import Foundation

struct KegContainer: Identifiable, Equatable, Sendable {
    let id: String
    let serialNumber: String
    let packageTypeID: String
    let packageTypeName: String
    let packageKind: String
    let volumeL: Double
    let status: String
    let lastFillLineID: String?
    let lastLotID: String?
    let outNote: String?
}

struct KegEvent: Identifiable, Equatable, Sendable {
    let id: String
    let eventType: String
    let occurredAt: String
    let oldStatus: String?
    let newStatus: String?
    let note: String?
}

struct KegDetail: Equatable, Sendable {
    let container: KegContainer
    let events: [KegEvent]
}

/// Bulk create: give `serialNumbers`, or `prefix` and `count` (1 to 500).
struct KegCreateRequest: Sendable {
    let packageTypeID: String
    let serialNumbers: [String]
    let prefix: String?
    let count: Int?
}

struct KegFillRequest: Sendable {
    let packagingRunLineID: String
    let containerIDs: [String]
    let lotID: String?
}

/// The label is a PDF with one page for each target.
struct KegLabel: Equatable, Sendable {
    let pdf: Data
}

enum KegServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

protocol KegService: Sendable {
    /// `query` filters on the serial number (`q`).
    func list(query: String?) async throws -> [KegContainer]
    func create(_ request: KegCreateRequest) async throws -> [KegContainer]
    func get(id: String) async throws -> KegDetail
    func fill(_ request: KegFillRequest) async throws -> [KegContainer]
    func retire(id: String, note: String?) async throws -> KegContainer
    func printLabel(id: String) async throws -> KegLabel
}

struct LiveKegService: KegService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func list(query: String?) async throws -> [KegContainer] {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.container_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(q: query))
            )
        }
        guard case .ok = output else {
            throw KegServiceError.unreadableResponse
        }
        return try decode(KegListDTO.self, from: capture).items.map(\.result)
    }

    func create(_ request: KegCreateRequest) async throws -> [KegContainer] {
        let workspaceID = try await workspaceID()
        let body = Components.Schemas.CreateContainers(
            count: request.count.map { Int32(clamping: $0) },
            package_type_id: request.packageTypeID,
            prefix: request.prefix,
            serial_numbers: request.serialNumbers.isEmpty ? nil : request.serialNumbers
        )
        let signature = try RetryKeys.Signature(operation: "container_create", workspaceID: workspaceID, body: body)
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.container_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output, let data = capture.data else {
                throw KegServiceError.unreadableResponse
            }
            return data
        }
        // The scan token of each new container is shown only once; labels carry new scan codes.
        return try decode(KegCreatedDTO.self, from: data).items.map(\.container.result)
    }

    func get(id: String) async throws -> KegDetail {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.container_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
        }
        guard case .ok = output else {
            throw KegServiceError.unreadableResponse
        }
        return try decode(KegDetailDTO.self, from: capture).result
    }

    func fill(_ request: KegFillRequest) async throws -> [KegContainer] {
        let workspaceID = try await workspaceID()
        let body = Components.Schemas.FillBody(
            container_ids: request.containerIDs,
            lot_id: request.lotID,
            packaging_run_line_id: request.packagingRunLineID
        )
        let signature = try RetryKeys.Signature(operation: "container_fill", workspaceID: workspaceID, body: body)
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.container_fill(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .ok = output, let data = capture.data else {
                throw KegServiceError.unreadableResponse
            }
            return data
        }
        return try decode(KegListDTO.self, from: data).items.map(\.result)
    }

    func retire(id: String, note: String?) async throws -> KegContainer {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.container_retire(
                .init(
                    path: .init(workspace_id: workspaceID, id: id),
                    body: .json(.init(note: note))
                )
            )
        }
        guard case .ok = output else {
            throw KegServiceError.unreadableResponse
        }
        return try decode(KegContainerDTO.self, from: capture).result
    }

    func printLabel(id: String) async throws -> KegLabel {
        let workspaceID = try await workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.label_print(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(paper: "a4"),
                    body: .json(.init(targets: [.init(id: id, kind: "container")]))
                )
            )
        }
        // The answer is a PDF; the raw bytes come from the capture, not from the generated body.
        guard case .ok = output, let pdf = capture.data else {
            throw KegServiceError.unreadableResponse
        }
        return KegLabel(pdf: pdf)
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
        return try decode(type, from: data)
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw KegServiceError.unreadableResponse
        }
    }
}

private struct KegContainerDTO: Decodable {
    let id: String
    let serialNumber: String
    let packageTypeId: String
    let packageTypeName: String
    let packageKind: String
    let volumeL: Double
    let status: String
    let lastFillLineId: String?
    let lastLotId: String?
    let outNote: String?

    var result: KegContainer {
        .init(
            id: id,
            serialNumber: serialNumber,
            packageTypeID: packageTypeId,
            packageTypeName: packageTypeName,
            packageKind: packageKind,
            volumeL: volumeL,
            status: status,
            lastFillLineID: lastFillLineId,
            lastLotID: lastLotId,
            outNote: outNote
        )
    }
}

/// `ContainerList` and `FillResult` both carry `items`.
private struct KegListDTO: Decodable {
    let items: [KegContainerDTO]
}

private struct KegCreatedDTO: Decodable {
    struct Item: Decodable {
        let container: KegContainerDTO
    }

    let items: [Item]
}

private struct KegEventDTO: Decodable {
    let id: String
    let eventType: String
    let occurredAt: String
    let oldStatus: String?
    let newStatus: String?
    let note: String?

    var result: KegEvent {
        .init(
            id: id,
            eventType: eventType,
            occurredAt: occurredAt,
            oldStatus: oldStatus,
            newStatus: newStatus,
            note: note
        )
    }
}

private struct KegDetailDTO: Decodable {
    let container: KegContainerDTO
    let events: [KegEventDTO]

    var result: KegDetail {
        .init(container: container.result, events: events.map(\.result))
    }
}
