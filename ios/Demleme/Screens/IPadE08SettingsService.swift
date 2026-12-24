import Foundation

/// The unit choices of one member (`user_settings_get`). A missing value is the region default.
struct IPadE08Settings: Equatable, Sendable {
    let values: [String: String]
    /// The version of the record, for `If-Match`.
    let etag: String
}

/// The unit settings of E08, with the values that the server allows.
enum IPadE08Unit: String, CaseIterable, Sendable {
    case unitSystem = "unit_system"
    case temperature = "temperature_unit"
    case gravity = "gravity_unit"
    case color = "color_unit"

    var options: [String] {
        switch self {
        case .unitSystem: ["metric", "us", "imperial"]
        case .temperature: ["celsius", "fahrenheit"]
        case .gravity: ["sg", "plato", "brix"]
        case .color: ["srm", "ebc"]
        }
    }
}

enum IPadE08SettingsServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

protocol IPadE08SettingsService: Sendable {
    func settings() async throws -> IPadE08Settings
    /// Changes one setting. A `nil` value sets the region default.
    func update(_ unit: IPadE08Unit, value: String?, etag: String) async throws -> IPadE08Settings
}

struct LiveIPadE08SettingsService: IPadE08SettingsService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func settings() async throws -> IPadE08Settings {
        let workspaceID = try await requireWorkspace()
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            let output = try await api.client.user_settings_get(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decode(response)
    }

    /// `user_settings_update`, a merge patch with `If-Match`.
    func update(_ unit: IPadE08Unit, value: String?, etag: String) async throws -> IPadE08Settings {
        let workspaceID = try await requireWorkspace()
        let patch: [String: Any] = [unit.rawValue: value.map { $0 as Any } ?? NSNull()]
        let body = try JSONSerialization.data(withJSONObject: patch)
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await APIClient.withBody(body, ifMatch: etag) {
                let output = try await api.client.user_settings_update(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        body: .application_merge_hyphen_patch_plus_json(.init())
                    )
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
        return try Self.decode(response)
    }

    private static func decode(_ response: APIResponseCapture) throws -> IPadE08Settings {
        guard let data = response.data,
              let record = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let settings = record["settings"] as? [String: Any],
              let etag = response.etag ?? (record["version"] as? NSNumber).map({ "\"\($0.intValue)\"" })
        else { throw IPadE08SettingsServiceError.unreadableResponse }
        return IPadE08Settings(values: settings.compactMapValues { $0 as? String }, etag: etag)
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE08SettingsServiceError.noWorkspace
        }
        return workspaceID
    }
}
