import CoreFoundation
import Foundation

// MARK: - Models

struct IPadStyleGuideSummary: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let detail: String?
}

struct IPadStyleSummary: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let category: String?
}

struct IPadStyleGuideDetail: Equatable, Sendable {
    let id: String
    let title: String
    var styles: [IPadStyleSummary]
}

enum IPadStyleFitStatus: String, Equatable, Sendable {
    case below
    case within
    case above
    case unknown
}

struct IPadStyleFitMetric: Identifiable, Equatable, Sendable {
    let key: String
    let value: Double
    let min: Double
    let max: Double
    let status: IPadStyleFitStatus
    var id: String { key }
}

struct IPadStyleFit: Equatable, Sendable {
    let styleID: String
    let recipeVersionID: String
    let metrics: [IPadStyleFitMetric]
    let withinCount: Int
}

struct IPadStyleSelection: Identifiable, Equatable, Sendable {
    let guideID: String
    let guideTitle: String
    let styleID: String
    let styleTitle: String
    var id: String { guideID + "/" + styleID }
}

struct IPadStyleColumn: Equatable, Sendable {
    let selection: IPadStyleSelection
    let fit: IPadStyleFit
}

// MARK: - Service

protocol IPadE38StyleGuideService: Sendable {
    func styleGuides() async throws -> [IPadStyleGuideSummary]
    func styleGuide(id: String) async throws -> IPadStyleGuideDetail
    func styles(guideID: String) async throws -> [IPadStyleSummary]
    func styleFit(recipeID: String, styleID: String) async throws -> IPadStyleFit
}

enum IPadE38StyleGuideServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE38StyleGuideService: IPadE38StyleGuideService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func styleGuides() async throws -> [IPadStyleGuideSummary] {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            var query = Operations.style_guide_list.Input.Query()
            query.limit = 200
            let output = try await api.client.style_guide_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeItems(data).map { object in
            IPadStyleGuideSummary(
                id: string(object["id"]) ?? UUID().uuidString,
                title: string(object["name"]) ?? "",
                detail: string(object["year"]) ?? string(object["license_note"])
            )
        }
    }

    func styleGuide(id: String) async throws -> IPadStyleGuideDetail {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.style_guide_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let object = try decodedObject(data)
        return IPadStyleGuideDetail(
            id: string(object["id"]) ?? id,
            title: string(object["name"]) ?? "",
            styles: []
        )
    }

    func styles(guideID: String) async throws -> [IPadStyleSummary] {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            var query = Operations.style_guide_styles.Input.Query()
            query.limit = 200
            let output = try await api.client.style_guide_styles(
                .init(path: .init(workspace_id: workspaceID, id: guideID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeItems(data).map { object in
            IPadStyleSummary(
                id: string(object["id"]) ?? UUID().uuidString,
                title: string(object["name"]) ?? "",
                category: string(object["category"]) ?? string(object["code"])
            )
        }
    }

    func styleFit(recipeID: String, styleID: String) async throws -> IPadStyleFit {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let query = Operations.style_fit_get.Input.Query(style_id: styleID)
            let output = try await api.client.style_fit_get(
                .init(
                    path: .init(workspace_id: workspaceID, recipe_id: recipeID),
                    query: query
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let object = try decodedObject(data)
        let metrics = (object["metrics"] as? [[String: Any]] ?? []).compactMap(metric(_:))
        return IPadStyleFit(
            styleID: string(object["style_id"]) ?? styleID,
            recipeVersionID: string(object["recipe_version_id"]) ?? "",
            metrics: metrics,
            withinCount: int(object["overall_within_count"]) ?? 0
        )
    }
}

// MARK: - Helpers

private extension LiveIPadE38StyleGuideService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE38StyleGuideServiceError.noWorkspace
        }
        return workspaceID
    }

    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE38StyleGuideServiceError.unreadableResponse
        }
        return data
    }

    func decodeItems(_ data: Data) throws -> [[String: Any]] {
        let object = try JSONSerialization.jsonObject(with: data)
        if let array = object as? [[String: Any]] {
            return array
        }
        if let page = object as? [String: Any],
           let items = page["items"] as? [[String: Any]] {
            return items
        }
        throw IPadE38StyleGuideServiceError.unreadableResponse
    }

    func decodedObject(_ data: Data) throws -> [String: Any] {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw IPadE38StyleGuideServiceError.unreadableResponse
        }
        return object
    }

    func metric(_ object: [String: Any]) -> IPadStyleFitMetric? {
        guard let key = string(object["key"]),
              let value = number(object["value"]),
              let min = number(object["min"]),
              let max = number(object["max"])
        else { return nil }
        return IPadStyleFitMetric(
            key: key,
            value: value,
            min: min,
            max: max,
            status: IPadStyleFitStatus(rawValue: string(object["status"]) ?? "") ?? .unknown
        )
    }

    func string(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            return value.isEmpty ? nil : value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            return nil
        case let value as NSNumber:
            return value.stringValue
        default:
            return nil
        }
    }

    func number(_ value: Any?) -> Double? {
        if let value = value as? NSNumber { return value.doubleValue }
        if let value = value as? Double { return value }
        if let value = value as? String { return Double(value) }
        return nil
    }

    func int(_ value: Any?) -> Int? {
        if let value = value as? NSNumber { return value.intValue }
        if let value = value as? Int { return value }
        if let value = value as? String { return Int(value) }
        return nil
    }
}
