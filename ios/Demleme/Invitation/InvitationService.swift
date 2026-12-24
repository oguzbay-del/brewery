import Foundation

struct InvitationAcceptance: Sendable, Equatable {
    let workspaceID: UUID
    let memberID: UUID
    let roleID: UUID
    let scopeKind: String?
    let scopeID: UUID?
}

/// What the holder of an invitation token sees before the accept (`invitations_preview`).
struct InvitationDetails: Sendable, Equatable, Decodable {
    let workspaceName: String
    let roleName: String
    let expiresAt: Date
    /// `pending` or `expired`, as the server sends it.
    let status: String
}

protocol InvitationService: Sendable {
    /// Reads the invitation before the accept. The server answers `404` for an unknown,
    /// used or revoked token.
    func preview(token: String) async throws -> InvitationDetails

    /// Accepts an invitation token. The server decides whether the token is
    /// valid or expired. The client must not compare it with the device clock.
    func accept(token: String) async throws -> InvitationAcceptance

    /// Sets the caller's PIN for shared devices in one workspace (`shareddevices_pinset`). The
    /// device keeps no copy and does not check it.
    func setPin(_ pin: String, workspaceID: UUID) async throws
}

enum InvitationServiceError: Error, Equatable, Sendable {
    case unreadableResponse
}

struct UnavailableInvitationService: InvitationService {
    let error: any Error

    func preview(token _: String) async throws -> InvitationDetails { throw error }
    func accept(token _: String) async throws -> InvitationAcceptance { throw error }
    func setPin(_: String, workspaceID _: UUID) async throws { throw error }
}

struct LiveInvitationService: InvitationService {
    let api: APIClient

    func preview(token: String) async throws -> InvitationDetails {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.invitations_preview(
                .init(body: .json(.init(token: token)))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw InvitationServiceError.unreadableResponse
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .rfc3339
        do {
            return try decoder.decode(InvitationDetails.self, from: data)
        } catch {
            throw InvitationServiceError.unreadableResponse
        }
    }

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
        do {
            // No key strategy: `CodingKeys` already has the snake_case names of the contract.
            return try JSONDecoder().decode(InvitationAcceptance.self, from: data)
        } catch {
            throw InvitationServiceError.unreadableResponse
        }
    }

    func setPin(_ pin: String, workspaceID: UUID) async throws {
        let output = try await api.client.shareddevices_pinset(
            .init(path: .init(ws: workspaceID.uuidString.lowercased()), body: .json(.init(pin: pin)))
        )
        guard case .noContent = output else { throw InvitationServiceError.unreadableResponse }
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
}
