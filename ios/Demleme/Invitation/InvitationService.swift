import Foundation

struct InvitationAcceptance: Sendable, Equatable {
    let workspaceID: UUID
    let memberID: UUID
    let roleID: UUID
    let scopeKind: String?
    let scopeID: UUID?
}

protocol InvitationService: Sendable {
    /// Accepts an invitation token. The server decides whether the token is
    /// valid or expired. The client must not compare it with the device clock.
    func accept(token: String) async throws -> InvitationAcceptance
}

enum InvitationServiceError: Error, Equatable, Sendable {
    case unreadableResponse
}

struct UnavailableInvitationService: InvitationService {
    let error: any Error

    func accept(token _: String) async throws -> InvitationAcceptance { throw error }
}

struct LiveInvitationService: InvitationService {
    let api: APIClient

    func accept(token: String) async throws -> InvitationAcceptance {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.invitations_accept(
                .init(body: .json(.init(token: token)))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw InvitationServiceError.unreadableResponse
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(InvitationAcceptance.self, from: data).value
        } catch {
            throw InvitationServiceError.unreadableResponse
        }
    }
}

extension InvitationAcceptance: Decodable {
    private enum CodingKeys: String, CodingKey {
        case workspaceID = "workspace_id"
        case memberID = "member_id"
        case roleID = "role_id"
        case scopeKind = "scope_kind"
        case scopeID = "scope_id"
    }

    var value: Self { self }
}
