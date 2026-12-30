import Foundation

struct SupportRequest: Sendable, Equatable, Identifiable {
    let id: UUID
    let publicNumber: Int64
    let topic: String
    var kind: String = "question"
    let title: String
    let status: String
    let relatedRecordKind: String?
    let relatedRecordID: UUID?
    let previousRequestID: UUID?
    let createdAt: Date
    let updatedAt: Date
    let version: Int64
}

struct SupportMessage: Sendable, Equatable, Identifiable {
    enum Author: String, Decodable, Sendable, Equatable {
        case customer
        case staff
    }

    let id: UUID
    let author: Author
    let body: String
    let retracted: Bool
    let editedAt: Date?
    let attachmentCount: Int64
    let createdAt: Date
    let version: Int64
}

struct SupportRequestDetail: Sendable, Equatable {
    let request: SupportRequest
    let messages: [SupportMessage]
}

struct NewSupportRequest: Sendable, Equatable {
    var kind: String = "question"
    let topic: String
    let title: String
    let body: String
    let relatedRecordKind: String?
    let relatedRecordID: UUID?
}

protocol SupportService: Sendable {
    func listRequests() async throws -> [SupportRequest]
    func getRequest(id: UUID) async throws -> SupportRequestDetail
    func createRequest(_ request: NewSupportRequest) async throws -> SupportRequestDetail
    func addMessage(to requestID: UUID, body: String) async throws -> SupportMessage
    func resolveRequest(id: UUID) async throws -> SupportRequestDetail
}

enum SupportServiceError: Error, Sendable, Equatable {
    case noWorkspace
    case unreadableResponse
}

struct UnavailableSupportService: SupportService {
    let error: any Error

    func listRequests() async throws -> [SupportRequest] { throw error }
    func getRequest(id _: UUID) async throws -> SupportRequestDetail { throw error }
    func createRequest(_: NewSupportRequest) async throws -> SupportRequestDetail { throw error }
    func addMessage(to _: UUID, body _: String) async throws -> SupportMessage { throw error }
    func resolveRequest(id _: UUID) async throws -> SupportRequestDetail { throw error }
}

#if DEBUG
struct FixtureSupportService: SupportService {
    var requests: [SupportRequestDetail]
    var failure: (any Error)?

    func listRequests() async throws -> [SupportRequest] {
        if let failure { throw failure }
        return requests.map(\.request)
    }

    func getRequest(id: UUID) async throws -> SupportRequestDetail {
        if let failure { throw failure }
        guard let detail = requests.first(where: { $0.request.id == id }) else {
            throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
        }
        return detail
    }

    func createRequest(_ request: NewSupportRequest) async throws -> SupportRequestDetail {
        if let failure { throw failure }
        let now = Date()
        let item = SupportRequest(
            id: UUID(),
            publicNumber: 5_001,
            topic: request.topic,
            kind: request.kind,
            title: request.title,
            status: "open",
            relatedRecordKind: request.relatedRecordKind,
            relatedRecordID: request.relatedRecordID,
            previousRequestID: nil,
            createdAt: now,
            updatedAt: now,
            version: 1
        )
        return SupportRequestDetail(
            request: item,
            messages: [
                SupportMessage(
                    id: UUID(),
                    author: .customer,
                    body: request.body,
                    retracted: false,
                    editedAt: nil,
                    attachmentCount: 0,
                    createdAt: now,
                    version: 1
                )
            ]
        )
    }

    func addMessage(to _: UUID, body: String) async throws -> SupportMessage {
        if let failure { throw failure }
        return SupportMessage(
            id: UUID(),
            author: .customer,
            body: body,
            retracted: false,
            editedAt: nil,
            attachmentCount: 0,
            createdAt: Date(),
            version: 1
        )
    }

    func resolveRequest(id: UUID) async throws -> SupportRequestDetail {
        if let failure { throw failure }
        guard let detail = requests.first(where: { $0.request.id == id }) else {
            throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
        }
        let request = detail.request
        return SupportRequestDetail(
            request: SupportRequest(
                id: request.id,
                publicNumber: request.publicNumber,
                topic: request.topic,
                kind: request.kind,
                title: request.title,
                status: "resolved",
                relatedRecordKind: request.relatedRecordKind,
                relatedRecordID: request.relatedRecordID,
                previousRequestID: request.previousRequestID,
                createdAt: request.createdAt,
                updatedAt: Date(),
                version: request.version + 1
            ),
            messages: detail.messages
        )
    }
}
#endif
