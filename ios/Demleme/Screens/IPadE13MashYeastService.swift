import CoreFoundation
import Foundation

protocol IPadE13MashYeastService: Sendable {
    /// Mash steps and the starter result for the E13 screen.
    func overview() async throws -> IPadScreenSnapshot
}

enum IPadE13MashYeastServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// Reads mash profiles and shows the server values. The client does no calculation.
///
/// `mash_profiles_list` is the read endpoint for this display screen. The other
/// profile endpoints (`mash_profiles_get`, `mash_profiles_update`) and
/// `yeast_starter_calculate` are the write and calculation endpoints. This screen
/// has no starter workflow, so it only shows the stored starter that the server
/// produced with `yeast_starter_calculate`.
struct LiveIPadE13MashYeastService: IPadE13MashYeastService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func overview() async throws -> IPadScreenSnapshot {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE13MashYeastServiceError.noWorkspace
        }
        let data = try await capture {
            var query = Operations.mash_profiles_list.Input.Query()
            query.limit = 50
            let output = try await api.client.mash_profiles_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let profiles = Self.profiles(from: data)
        var sections: [IPadScreenSection] = []
        let steps = Self.stepsSection(from: profiles)
        if !steps.records.isEmpty {
            sections.append(steps)
        }
        if let starter = Self.starterSection(from: profiles) {
            sections.append(starter)
        }
        return IPadScreenSnapshot(sections: sections)
    }
}

private extension LiveIPadE13MashYeastService {
    static let hiddenKeys: Set<String> = [
        "id", "workspace_id", "mash_profile_id", "profile_id", "created_at", "updated_at",
    ]

    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE13MashYeastServiceError.unreadableResponse
        }
        return data
    }

    static func profiles(from data: Data) -> [[String: Any]] {
        guard let object = try? JSONSerialization.jsonObject(with: data) else { return [] }
        if let page = object as? [String: Any] {
            for key in ["items", "mash_profiles", "profiles"] {
                if let items = page[key] as? [[String: Any]] { return items }
            }
            return [page]
        }
        if let array = object as? [[String: Any]] { return array }
        return []
    }

    static func stepsSection(from profiles: [[String: Any]]) -> IPadScreenSection {
        var records: [IPadScreenRecord] = []
        for (profileIndex, profile) in profiles.enumerated() {
            let steps = profile["steps"] as? [[String: Any]] ?? []
            for (stepIndex, step) in steps.enumerated() {
                records.append(stepRecord(profile: profileIndex, index: stepIndex, step: step))
            }
        }
        return IPadScreenSection(title: IPadText.section(.steps), records: records)
    }

    static func stepRecord(profile: Int, index: Int, step: [String: Any]) -> IPadScreenRecord {
        let id = scalar(step["id"]) ?? "step-\(profile)-\(index)"
        let title = scalar(step["name"]) ?? scalar(step["title"]) ?? IPadText.state("details")
        let fields = scalarFields(step, excluding: ["id", "name", "title"])
        return IPadScreenRecord(id: id, title: title, summary: nil, fields: fields)
    }

    static func starterSection(from profiles: [[String: Any]]) -> IPadScreenSection? {
        for profile in profiles {
            let starter = (profile["starter"] as? [String: Any])
                ?? (profile["yeast_starter"] as? [String: Any])
            guard let starter else { continue }
            let fields = scalarFields(starter, excluding: [])
            if fields.isEmpty { continue }
            let title = scalar(starter["name"]) ?? IPadText.state("details")
            let record = IPadScreenRecord(id: "starter", title: title, summary: nil, fields: fields)
            return IPadScreenSection(title: IPadText.state("details"), records: [record])
        }
        return nil
    }

    static func scalarFields(
        _ object: [String: Any],
        excluding excluded: Set<String>
    ) -> [IPadRecordField] {
        object.keys.sorted().compactMap { key in
            guard !excluded.contains(key), !hiddenKeys.contains(key) else { return nil }
            guard let value = scalar(object[key]) else { return nil }
            return IPadRecordField(label: IPadText.fieldLabel(key), value: value)
        }
    }

    static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String: value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default: nil
        }
    }
}
