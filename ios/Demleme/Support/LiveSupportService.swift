import Foundation

/// Uses only the support request operations defined by the generated OpenAPI client.
struct LiveSupportService: SupportService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func listRequests() async throws -> [SupportRequest] {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.supportrequest_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(status: nil, limit: 200, cursor: nil)
                )
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode(SupportPageDTO.self, from: capture).items.map(\.value)
    }

    func getRequest(id: UUID) async throws -> SupportRequestDetail {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.supportrequest_get(
                .init(path: .init(workspace_id: workspaceID, id: id.uuidString))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode(SupportDetailDTO.self, from: capture).value
    }

    func createRequest(_ request: NewSupportRequest) async throws -> SupportRequestDetail {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.supportrequest_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                body: request.body,
                                diagnostics: nil,
                                previous_request_id: nil,
                                related_record_id: request.relatedRecordID?.uuidString,
                                related_record_kind: request.relatedRecordKind,
                                title: request.title,
                                topic: request.topic
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output else { throw APIError.unexpected(status: 0) }
        return try decode(SupportDetailDTO.self, from: capture).value
    }

    func addMessage(to requestID: UUID, body: String) async throws -> SupportMessage {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.supportmessage_create(
                    .init(
                        path: .init(workspace_id: workspaceID, id: requestID.uuidString),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(.init(body: body))
                    )
                )
            }
        }
        guard case .created = output else { throw APIError.unexpected(status: 0) }
        return try decode(SupportMessageDTO.self, from: capture).value
    }

    func resolveRequest(id: UUID) async throws -> SupportRequestDetail {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.supportrequest_resolve(
                .init(path: .init(workspace_id: workspaceID, id: id.uuidString))
            )
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try decode(SupportDetailDTO.self, from: capture).value
    }

    private func requireWorkspace() async throws -> String {
        guard let id = try await workspace.workspaceID() else {
            throw SupportServiceError.noWorkspace
        }
        return id
    }

    private func decode<T: Decodable>(_ type: T.Type, from capture: APIResponseCapture) throws -> T {
        guard let data = capture.data else { throw SupportServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .rfc3339
        do {
            return try decoder.decode(type, from: data)
        } catch {
            throw SupportServiceError.unreadableResponse
        }
    }
}

private struct SupportPageDTO: Decodable {
    let items: [SupportRequestDTO]
}

private struct SupportDetailDTO: Decodable {
    let request: SupportRequestDTO
    let messages: [SupportMessageDTO]

    var value: SupportRequestDetail {
        SupportRequestDetail(request: request.value, messages: messages.map(\.value))
    }
}

private struct SupportRequestDTO: Decodable {
    let id: UUID
    let publicNumber: Int64
    let topic: String
    let title: String
    let status: String
    let relatedRecordKind: String?
    let relatedRecordID: UUID?
    let previousRequestID: UUID?
    let createdAt: Date
    let updatedAt: Date
    let version: Int64

    /// `.convertFromSnakeCase` gives `...Id`, so the `...ID` names need their converted form.
    private enum CodingKeys: String, CodingKey {
        case id, publicNumber, topic, title, status, relatedRecordKind, createdAt, updatedAt, version
        case relatedRecordID = "relatedRecordId"
        case previousRequestID = "previousRequestId"
    }

    var value: SupportRequest {
        SupportRequest(
            id: id,
            publicNumber: publicNumber,
            topic: topic,
            title: title,
            status: status,
            relatedRecordKind: relatedRecordKind,
            relatedRecordID: relatedRecordID,
            previousRequestID: previousRequestID,
            createdAt: createdAt,
            updatedAt: updatedAt,
            version: version
        )
    }
}

private struct SupportMessageDTO: Decodable {
    let id: UUID
    let author: SupportMessage.Author
    let body: String
    let retracted: Bool
    let editedAt: Date?
    let attachmentCount: Int64
    let createdAt: Date
    let version: Int64

    var value: SupportMessage {
        SupportMessage(
            id: id,
            author: author,
            body: body,
            retracted: retracted,
            editedAt: editedAt,
            attachmentCount: attachmentCount,
            createdAt: createdAt,
            version: version
        )
    }
}
