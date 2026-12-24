import Foundation

// E12 water and mash pH models and service.
// The server calculates ions, salts and pH. This file sends the typed values and decodes the answer.

/// The six ions of a water profile. The raw value is the start of the contract field names.
enum IPadE12Ion: String, CaseIterable, Sendable {
    case calcium, magnesium, sodium, sulfate, chloride, bicarbonate

    /// Field of `WaterProfile` (mg/L).
    var profileField: String { "\(rawValue)_mg_l" }
    /// Field of the ion objects of the water tools (ppm).
    var toolField: String { "\(rawValue)_ppm" }
}

/// Salts of the water tools. The raw value is the server code.
enum IPadE12Salt: String, CaseIterable, Sendable {
    case gypsum
    case calciumChloride = "calcium_chloride"
    case epsom
    case tableSalt = "table_salt"
    case bakingSoda = "baking_soda"
    case chalk
    case magnesiumChloride = "magnesium_chloride"
    case picklingLime = "pickling_lime"
}

struct IPadE12WaterProfile: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    /// `source` or `target`.
    var kind: String = "source"
    /// The version of the record, for `If-Match`.
    var version: Int = 1
    var phValue: Double?
    /// The ions that the server stores, with `IPadE12Ion` raw values as ids.
    var ions: [IPadE12ProfileValue]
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

/// The inputs of `tool_water_calculate`. Volumes and salt amounts are typed by the user.
struct IPadE12WaterCalcRequest: Equatable, Sendable {
    let source: IPadE12WaterProfile
    let mashWaterL: Double
    let spargeL: Double
    /// Grams of each salt in the mash, with `IPadE12Salt` raw values as ids.
    let salts: [IPadE12ProfileValue]
}

/// The server figures of the mash water. The app shows them unchanged.
struct IPadE12WaterCalcResult: Equatable, Sendable {
    let waterPh: Double?
    let mash: [IPadE12ProfileValue]
    let stats: [IPadE12ProfileValue]
    let warnings: [String]
}

/// The inputs of `tool_profile_match`.
struct IPadE12ProfileMatchRequest: Equatable, Sendable {
    let source: IPadE12WaterProfile
    let target: IPadE12WaterProfile
    let mashWaterL: Double
    let spargeL: Double
    let excludesChalk: Bool
}

struct IPadE12ProfileMatchResult: Equatable, Sendable {
    let mash: [IPadE12ProfileValue]
    let sparge: [IPadE12ProfileValue]
    /// The ions of the result, with `IPadE12Ion` raw values as ids.
    let bestFit: [IPadE12ProfileValue]
}

enum IPadE12WaterMashServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    /// `422`: the paths of the refused fields, for example `/waters/0/ph`.
    case invalidFields([String])
}

protocol IPadE12WaterMashService: Sendable {
    func waterProfiles() async throws -> [IPadE12WaterProfile]
    func waterProfile(id: String) async throws -> IPadE12WaterProfile
    /// Saves the ions of one profile. `version` is the version that the user read.
    func updateWaterProfile(
        id: String,
        version: Int,
        ions: [IPadE12ProfileValue]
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

    /// `water_profiles_update` (merge patch with `If-Match`). The contract has no
    /// `Idempotency-Key` for it: the version stops a second write.
    func updateWaterProfile(
        id: String,
        version: Int,
        ions: [IPadE12ProfileValue]
    ) async throws -> IPadE12WaterProfile {
        let workspaceID = try await requireWorkspace()
        let patch = Self.patch(ions)
        let data = try await capture {
            try await APIClient.withHeaders(ifMatch: "\"\(version)\"") {
                let output = try await api.client.water_profiles_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: id),
                        body: .application_merge_hyphen_patch_plus_json(patch)
                    )
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
        guard let profile = try Self.decodeWaterProfile(data) else {
            throw IPadE12WaterMashServiceError.unreadableResponse
        }
        return profile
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

    /// `tool_water_calculate`. The server calculates the ions and the figures.
    func calculate(_ request: IPadE12WaterCalcRequest) async throws -> IPadE12WaterCalcResult {
        let workspaceID = try await requireWorkspace()
        let body = try Self.calculateBody(request)
        let data = try await capture {
            let output = try await api.client.tool_water_calculate(
                .init(path: .init(workspace_id: workspaceID), body: .json(body))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decodeCalculation(data)
    }

    /// `tool_profile_match`. The server finds the salt amounts.
    func profileMatch(_ request: IPadE12ProfileMatchRequest) async throws -> IPadE12ProfileMatchResult {
        let workspaceID = try await requireWorkspace()
        let body = try Self.matchBody(request)
        let data = try await capture {
            let output = try await api.client.tool_profile_match(
                .init(path: .init(workspace_id: workspaceID), body: .json(body))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decodeMatch(data)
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
        do {
            try await APIClient.capturing(response) {
                try await operation()
            }
        } catch where APIError.unwrap(error)?.status == 422 {
            throw IPadE12WaterMashServiceError.invalidFields(Self.refusedFields(response.errorBody))
        }
        guard let data = response.data else {
            throw IPadE12WaterMashServiceError.unreadableResponse
        }
        return data
    }

    static func refusedFields(_ body: Data?) -> [String] {
        let problem = body.flatMap { try? Self.object(from: $0) }
        let errors = problem?["errors"] as? [[String: Any]] ?? []
        return errors.compactMap { text($0["field"]) }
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
        let ions = IPadE12Ion.allCases.compactMap { ion in
            number(object[ion.profileField]).map { IPadE12ProfileValue(id: ion.rawValue, value: $0) }
        }
        return IPadE12WaterProfile(
            id: id,
            name: text(object["name"]) ?? id,
            kind: text(object["kind"]) ?? "source",
            version: number(object["version"]).map { Int($0) } ?? 1,
            phValue: number(object["ph"]),
            ions: ions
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
