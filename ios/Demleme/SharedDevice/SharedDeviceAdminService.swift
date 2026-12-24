import Foundation

/// A shared device of the workspace (`SharedDeviceSummary`).
struct SharedDeviceRecord: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let idleTimeoutMin: Int
    let isRevoked: Bool
}

/// One request to turn on the mode. A new try after a lost answer sends the same values, so the
/// server makes one device only.
struct SharedDeviceDraft: Equatable, Sendable {
    let name: String
    let idleTimeoutMin: Int
    let key: String
    let idempotencyKey: String
}

/// `403` `passkey_enrollment_required`: an administrator needs a passkey first.
struct SharedDevicePasskeyNeeded: Error, Equatable {}

/// The calls of the signed-in user. The server checks `devices.manage`, and the second step for
/// `create`.
protocol SharedDeviceAdminService: Sendable {
    /// The app shows the device controls only with this permission. The server decides.
    func canManage() async throws -> Bool
    func devices() async throws -> [SharedDeviceRecord]
    /// The caller's own PIN. A new PIN replaces the old one and removes its lock.
    func setPin(_ pin: String) async throws
    func create(_ draft: SharedDeviceDraft) async throws -> SharedDeviceIdentity
    func revoke(id: String) async throws
    /// Closes the session of `token` on the server. The device can have removed the token before.
    func endSession(token: String) async throws
}

struct LiveSharedDeviceAdminService: SharedDeviceAdminService {
    static let permission = "devices.manage"

    let api: APIClient
    let workspace: WorkspaceResolver

    func canManage() async throws -> Bool {
        try await workspace.context()?.permissions.contains(Self.permission) ?? false
    }

    func devices() async throws -> [SharedDeviceRecord] {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        _ = try await APIClient.capturing(capture) {
            try await api.client.shareddevices_list(.init(path: .init(ws: workspaceID)))
        }
        return try decode([DeviceDTO].self, from: capture).map(\.value)
    }

    func setPin(_ pin: String) async throws {
        let workspaceID = try await requireWorkspace()
        let output = try await api.client.shareddevices_pinset(
            .init(path: .init(ws: workspaceID), body: .json(.init(pin: pin)))
        )
        guard case .noContent = output else { throw ProductScreenServiceError.unreadableResponse }
    }

    func create(_ draft: SharedDeviceDraft) async throws -> SharedDeviceIdentity {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        do {
            _ = try await APIClient.withHeaders(idempotencyKey: draft.idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.shareddevices_create(.init(
                        path: .init(ws: workspaceID),
                        body: .json(.init(
                            device_key: draft.key,
                            idle_timeout_min: Int32(clamping: draft.idleTimeoutMin),
                            name: draft.name
                        ))
                    ))
                }
            }
        } catch {
            if Self.needsPasskey(capture.errorBody) { throw SharedDevicePasskeyNeeded() }
            throw error
        }
        let device = try decode(DeviceDTO.self, from: capture)
        return SharedDeviceIdentity(
            deviceID: device.id,
            workspaceID: workspaceID,
            key: draft.key,
            name: device.name,
            idleTimeoutMin: device.idleTimeoutMin
        )
    }

    func revoke(id: String) async throws {
        let workspaceID = try await requireWorkspace()
        let output = try await api.client.shareddevices_revoke(
            .init(path: .init(ws: workspaceID, id: id))
        )
        guard case .noContent = output else { throw ProductScreenServiceError.unreadableResponse }
    }

    func endSession(token: String) async throws {
        _ = try await APIClient.withSession(token: token) {
            try await api.client.me_session_delete(.init())
        }
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        return workspaceID
    }

    private static func needsPasskey(_ body: Data?) -> Bool {
        guard let body, let problem = try? JSONDecoder().decode(IssuesDTO.self, from: body) else { return false }
        return problem.errors?.contains { $0.code == "passkey_enrollment_required" } ?? false
    }

    private func decode<T: Decodable>(_ type: T.Type, from capture: APIResponseCapture) throws -> T {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        guard let data = capture.data, let value = try? decoder.decode(type, from: data) else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return value
    }
}

private struct DeviceDTO: Decodable {
    let id: String
    let name: String
    let idleTimeoutMin: Int
    let revokedAt: String?

    var value: SharedDeviceRecord {
        .init(id: id, name: name, idleTimeoutMin: idleTimeoutMin, isRevoked: revokedAt != nil)
    }
}

private struct IssuesDTO: Decodable {
    struct Issue: Decodable {
        let code: String
    }

    let errors: [Issue]?
}
