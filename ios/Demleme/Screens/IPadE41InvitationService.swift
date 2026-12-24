import CoreFoundation
import Foundation

protocol IPadE41InvitationService: Sendable {
    func overview() async throws -> IPadE41InvitationSnapshot
    func create(email: String, roleID: String) async throws -> IPadE41CreatedInvitation
    func revoke(id: String) async throws
}

struct IPadE41Role: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
}

struct IPadE41Invitation: Identifiable, Equatable, Sendable {
    let id: String
    let roleID: String
    let roleName: String?
    let scopeKind: String?
    let expiresAt: String?

    init(
        id: String,
        roleID: String,
        roleName: String? = nil,
        scopeKind: String? = nil,
        expiresAt: String? = nil
    ) {
        self.id = id
        self.roleID = roleID
        self.roleName = roleName
        self.scopeKind = scopeKind
        self.expiresAt = expiresAt
    }
}

struct IPadE41InvitationSnapshot: Equatable, Sendable {
    let roles: [IPadE41Role]
    let invitations: [IPadE41Invitation]

    var isEmpty: Bool {
        roles.isEmpty && invitations.isEmpty
    }
}

struct IPadE41CreatedInvitation: Equatable, Sendable {
    let invitation: IPadE41Invitation
    let emailSent: Bool
}

enum IPadE41InvitationServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE41InvitationService: IPadE41InvitationService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func overview() async throws -> IPadE41InvitationSnapshot {
        let workspaceID = try await requireWorkspace()
        async let rolesData = loadRoles(workspaceID: workspaceID)
        async let invitationsData = loadInvitations(workspaceID: workspaceID)
        let roles = try decodeRoles(try await rolesData)
        let invitations = try decodeInvitations(try await invitationsData, roles: roles)
        return IPadE41InvitationSnapshot(roles: roles, invitations: invitations)
    }

    func create(email: String, roleID: String) async throws -> IPadE41CreatedInvitation {
        let workspaceID = try await requireWorkspace()
        let body = Components.Schemas.NewInvitation(email: email, role_id: roleID)
        let signature = try RetryKeys.Signature(operation: "invitations_create", workspaceID: workspaceID, body: body)
        let data: Data = try await retryKeys.perform(signature) { key in
            try await capture {
                // The API requires an idempotency key on this operation.
                let output = try await APIClient.withHeaders(idempotencyKey: key) {
                    try await api.client.invitations_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: key),
                            body: .json(body)
                        )
                    )
                }
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
        return try decodeCreated(data)
    }

    func revoke(id: String) async throws {
        let workspaceID = try await requireWorkspace()
        // The answer has no body, so it does not go through `capture`.
        let output = try await api.client.invitations_revoke(
            .init(path: .init(workspace_id: workspaceID, id: id))
        )
        guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        // The revoked invitation can be one whose answer was lost: an equal one that follows is new.
        retryKeys.forget(operation: "invitations_create")
    }
}

private extension LiveIPadE41InvitationService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE41InvitationServiceError.noWorkspace
        }
        return workspaceID
    }

    func loadRoles(workspaceID: String) async throws -> Data {
        try await capture {
            let output = try await api.client.roles_list(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func loadInvitations(workspaceID: String) async throws -> Data {
        try await capture {
            let output = try await api.client.invitations_list(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE41InvitationServiceError.unreadableResponse
        }
        return data
    }

    func decodeRoles(_ data: Data) throws -> [IPadE41Role] {
        try records(data).compactMap { object -> IPadE41Role? in
            guard let id = Self.scalar(object["id"]),
                  let name = Self.scalar(object["name"])
            else {
                return nil
            }
            return IPadE41Role(id: id, name: name)
        }
    }

    func decodeInvitations(
        _ data: Data,
        roles: [IPadE41Role]
    ) throws -> [IPadE41Invitation] {
        var names: [String: String] = [:]
        for role in roles {
            names[role.id] = role.name
        }
        return try records(data).compactMap { object -> IPadE41Invitation? in
            guard let id = Self.scalar(object["id"]),
                  let roleID = Self.scalar(object["role_id"])
            else {
                return nil
            }
            return IPadE41Invitation(
                id: id,
                roleID: roleID,
                roleName: names[roleID],
                scopeKind: Self.scalar(object["scope_kind"]),
                expiresAt: Self.scalar(object["expires_at"])
            )
        }
    }

    func decodeCreated(_ data: Data) throws -> IPadE41CreatedInvitation {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = Self.scalar(object["id"]),
              let roleID = Self.scalar(object["role_id"])
        else {
            throw IPadE41InvitationServiceError.unreadableResponse
        }
        return IPadE41CreatedInvitation(
            invitation: IPadE41Invitation(
                id: id,
                roleID: roleID,
                scopeKind: Self.scalar(object["scope_kind"]),
                expiresAt: Self.scalar(object["expires_at"])
            ),
            emailSent: object["email_sent"] as? Bool ?? false
        )
    }

    func records(_ data: Data) throws -> [[String: Any]] {
        let object = try JSONSerialization.jsonObject(with: data)
        if let array = object as? [[String: Any]] {
            return array
        }
        if let page = object as? [String: Any] {
            for key in ["items", "invitations", "roles"] {
                if let array = page[key] as? [[String: Any]] {
                    return array
                }
            }
        }
        throw IPadE41InvitationServiceError.unreadableResponse
    }

    static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default:
            nil
        }
    }
}
