import CoreFoundation
import Foundation

protocol IPadE41InvitationService: Sendable {
    func overview() async throws -> IPadE41InvitationSnapshot
    func create(email: String, roleID: String) async throws -> IPadE41CreatedInvitation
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
