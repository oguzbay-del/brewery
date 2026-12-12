import Foundation

// E12 water and mash pH models and service.
// The server calculates ions, salts, acids and pH. This file only decodes and shows them.
// This screen reads only. #849 adds the write and calculation binding.

struct IPadE12WaterProfile: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let phValue: Double?
    let ions: [IPadE12ProfileValue]
    let salts: [IPadE12ProfileValue]
}

struct IPadE12MashProfile: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let targetPhValue: Double?
    let acids: [IPadE12ProfileValue]
}

struct IPadE12ProfileValue: Identifiable, Equatable, Sendable {
    let id: String
    let value: Double
}

struct IPadE12WaterMashSnapshot: Equatable, Sendable {
    let waterProfiles: [IPadE12WaterProfile]
    let mashProfiles: [IPadE12MashProfile]

    var isEmpty: Bool {
        waterProfiles.isEmpty && mashProfiles.isEmpty
    }
}

struct IPadE12WaterCalcRequest: Equatable, Sendable {
    let kind: String
}

struct IPadE12WaterCalcResult: Equatable, Sendable {
    let phValue: Double?
}

struct IPadE12ProfileMatchRequest: Equatable, Sendable {
    let batchID: String
}

struct IPadE12ProfileMatchResult: Equatable, Sendable {
    let score: Double?
}

enum IPadE12WaterMashServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    case notAvailable
}

protocol IPadE12WaterMashService: Sendable {
    func waterProfiles() async throws -> [IPadE12WaterProfile]
    func waterProfile(id: String) async throws -> IPadE12WaterProfile
    func updateWaterProfile(
        id: String,
        ions: [IPadE12ProfileValue],
        salts: [IPadE12ProfileValue]
    ) async throws -> IPadE12WaterProfile
    func mashProfiles() async throws -> [IPadE12MashProfile]
    func mashProfile(id: String) async throws -> IPadE12MashProfile
    func calculate(_ request: IPadE12WaterCalcRequest) async throws -> IPadE12WaterCalcResult
    func profileMatch(_ request: IPadE12ProfileMatchRequest) async throws -> IPadE12ProfileMatchResult
}

struct LiveIPadE12WaterMashService: IPadE12WaterMashService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func waterProfiles() async throws -> [IPadE12WaterProfile] {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.water_profiles_list(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decodeWaterProfiles(data)
    }

    func waterProfile(id: String) async throws -> IPadE12WaterProfile {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.water_profiles_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let profile = try Self.decodeWaterProfile(data) else {
            throw IPadE12WaterMashServiceError.unreadableResponse
        }
        return profile
    }

    func updateWaterProfile(
        id: String,
        ions: [IPadE12ProfileValue],
        salts: [IPadE12ProfileValue]
    ) async throws -> IPadE12WaterProfile {
        throw IPadE12WaterMashServiceError.notAvailable
    }

    func mashProfiles() async throws -> [IPadE12MashProfile] {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.mash_profiles_list(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decodeMashProfiles(data)
    }

    func mashProfile(id: String) async throws -> IPadE12MashProfile {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.mash_profiles_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let profile = try Self.decodeMashProfile(data) else {
            throw IPadE12WaterMashServiceError.unreadableResponse
        }
        return profile
    }

    func calculate(_ request: IPadE12WaterCalcRequest) async throws -> IPadE12WaterCalcResult {
        throw IPadE12WaterMashServiceError.notAvailable
    }

    func profileMatch(_ request: IPadE12ProfileMatchRequest) async throws -> IPadE12ProfileMatchResult {
        throw IPadE12WaterMashServiceError.notAvailable
    }
}

private extension LiveIPadE12WaterMashService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE12WaterMashServiceError.noWorkspace
        }
        return workspaceID
    }

    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE12WaterMashServiceError.unreadableResponse
        }
        return data
    }

    static func decodeWaterProfiles(_ data: Data) throws -> [IPadE12WaterProfile] {
        let objects = try arrayOfObjects(data)
        return objects.compactMap { waterProfile(from: $0) }
    }

    static func decodeWaterProfile(_ data: Data) throws -> IPadE12WaterProfile? {
        guard let object = try object(from: data) else { return nil }
        return waterProfile(from: object)
    }

    static func decodeMashProfiles(_ data: Data) throws -> [IPadE12MashProfile] {
        let objects = try arrayOfObjects(data)
        return objects.compactMap { mashProfile(from: $0) }
    }

    static func decodeMashProfile(_ data: Data) throws -> IPadE12MashProfile? {
        guard let object = try object(from: data) else { return nil }
        return mashProfile(from: object)
    }

    static func waterProfile(from object: [String: Any]) -> IPadE12WaterProfile? {
        guard let id = text(object["id"]) else { return nil }
        let name = text(object["name"]) ?? text(object["title"]) ?? id
        return IPadE12WaterProfile(
            id: id,
            name: name,
            phValue: number(object["ph"]) ?? number(object["ph_estimate"]),
            ions: profileValues(object["ions"]),
            salts: profileValues(object["salts"])
        )
    }

    static func mashProfile(from object: [String: Any]) -> IPadE12MashProfile? {
        guard let id = text(object["id"]) else { return nil }
        let name = text(object["name"]) ?? text(object["title"]) ?? id
        return IPadE12MashProfile(
            id: id,
            name: name,
            targetPhValue: number(object["target_ph"]) ?? number(object["ph"]),
            acids: profileValues(object["acids"])
        )
    }

    static func profileValues(_ value: Any?) -> [IPadE12ProfileValue] {
        guard let dictionary = value as? [String: Any] else { return [] }
        let entries = dictionary.compactMap { key, element -> IPadE12ProfileValue? in
            guard let amount = number(element) else { return nil }
            return IPadE12ProfileValue(id: key, value: amount)
        }
        return entries.sorted { $0.id < $1.id }
    }

    static func text(_ value: Any?) -> String? {
        return value as? String
    }

    static func number(_ value: Any?) -> Double? {
        if let amount = value as? NSNumber {
            return amount.doubleValue
        }
        if let amount = value as? Double {
            return amount
        }
        return nil
    }

    static func object(from data: Data) throws -> [String: Any]? {
        let value = try JSONSerialization.jsonObject(with: data)
        return value as? [String: Any]
    }

    static func arrayOfObjects(_ data: Data) throws -> [[String: Any]] {
        let value = try JSONSerialization.jsonObject(with: data)
        if let array = value as? [[String: Any]] {
            return array
        }
        if let page = value as? [String: Any], let items = page["items"] as? [[String: Any]] {
            return items
        }
        return []
    }
}
