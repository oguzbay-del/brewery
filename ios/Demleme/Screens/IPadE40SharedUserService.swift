import Foundation

/// A member who has a PIN on the shared device (`MemberTile`).
struct SharedDeviceMember: Identifiable, Equatable, Sendable {
    let id: String
    let displayName: String

    /// The first letters of the first two words, for the picture of the tile.
    var initials: String {
        displayName.split(separator: " ").prefix(2).map { String($0.prefix(1)) }.joined().localizedUppercase
    }
}

/// The user session of a member on the shared device (`SwitchResponse`).
struct SharedDeviceSession: Equatable, Sendable {
    let token: String
    let member: SharedDeviceMember
    let idleTimeoutMin: Int
}

/// A refusal of the device endpoints. The server names it in a field issue.
enum SharedDeviceProblem: Error, Equatable, Sendable {
    /// `401` `device_key_invalid`: the device is revoked or its key was changed.
    case keyInvalid
    /// `401` `pin_invalid`.
    case wrongPin
    /// `429` `pin_locked`: too many wrong PINs of this member.
    case pinLocked
    /// `429`: too many tries on this device.
    case tooManyAttempts
    /// `403` `module_disabled`: the workspace is in Home mode, or its plan has no Team module.
    case moduleOff
    case unreadableResponse

    /// The known refusal of a problem body, or the error itself.
    static func refusal(_ error: any Error, body: Data?) -> any Error {
        let issues = body.flatMap { try? JSONDecoder().decode(IssuesDTO.self, from: $0) }?.errors ?? []
        for issue in issues {
            switch issue.code {
            case "device_key_invalid": return SharedDeviceProblem.keyInvalid
            case "pin_invalid": return SharedDeviceProblem.wrongPin
            case "pin_locked": return SharedDeviceProblem.pinLocked
            default: continue
            }
        }
        let problem = APIError.unwrap(error)
        if problem?.code == "module_disabled" { return SharedDeviceProblem.moduleOff }
        return problem?.status == 429 ? SharedDeviceProblem.tooManyAttempts : error
    }
}

private struct IssuesDTO: Decodable {
    struct Issue: Decodable {
        let code: String
    }

    let errors: [Issue]?
}

/// The three calls that the device makes with its own key. They need no user session.
protocol SharedDeviceService: Sendable {
    func members(of device: SharedDeviceIdentity) async throws -> [SharedDeviceMember]
    func switchUser(on device: SharedDeviceIdentity, memberID: String, pin: String) async throws -> SharedDeviceSession
    func lock(_ device: SharedDeviceIdentity) async throws
}

struct LiveSharedDeviceService: SharedDeviceService {
    let api: APIClient

    func members(of device: SharedDeviceIdentity) async throws -> [SharedDeviceMember] {
        let capture = APIResponseCapture()
        try await send(capture) {
            _ = try await api.client.shareddevices_members(.init(
                path: .init(id: device.deviceID),
                headers: .init(X_hyphen_Device_hyphen_Key: device.key)
            ))
        }
        return try decode([MemberDTO].self, from: capture).map(\.value)
    }

    func switchUser(
        on device: SharedDeviceIdentity,
        memberID: String,
        pin: String
    ) async throws -> SharedDeviceSession {
        let capture = APIResponseCapture()
        try await send(capture) {
            _ = try await api.client.shareddevices_switch(.init(
                path: .init(id: device.deviceID),
                headers: .init(X_hyphen_Device_hyphen_Key: device.key),
                body: .json(.init(member_id: memberID, pin: pin))
            ))
        }
        let answer = try decode(SwitchDTO.self, from: capture)
        guard let token = answer.session.token, !token.isEmpty else {
            throw SharedDeviceProblem.unreadableResponse
        }
        return SharedDeviceSession(
            token: token,
            member: answer.member.value,
            idleTimeoutMin: answer.idleTimeoutMin
        )
    }

    func lock(_ device: SharedDeviceIdentity) async throws {
        try await send(APIResponseCapture()) {
            _ = try await api.client.shareddevices_lock(.init(
                path: .init(id: device.deviceID),
                headers: .init(X_hyphen_Device_hyphen_Key: device.key)
            ))
        }
    }

    private func send(
        _ capture: APIResponseCapture,
        _ operation: @Sendable () async throws -> Void
    ) async throws {
        do {
            try await APIClient.capturing(capture, operation: operation)
        } catch {
            throw SharedDeviceProblem.refusal(error, body: capture.errorBody)
        }
    }

    private func decode<T: Decodable>(_ type: T.Type, from capture: APIResponseCapture) throws -> T {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        guard let data = capture.data, let value = try? decoder.decode(type, from: data) else {
            throw SharedDeviceProblem.unreadableResponse
        }
        return value
    }
}

private struct MemberDTO: Decodable {
    let memberId: String
    let displayName: String

    var value: SharedDeviceMember { .init(id: memberId, displayName: displayName) }
}

private struct SwitchDTO: Decodable {
    struct Session: Decodable {
        let token: String?
    }

    let session: Session
    let member: MemberDTO
    let idleTimeoutMin: Int
}
