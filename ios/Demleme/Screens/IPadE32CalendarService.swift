import CoreFoundation
import Foundation

/// Date range for the calendar list query, as ISO days (yyyy-MM-dd). Query only.
struct IPadCalendarRange: Equatable, Sendable {
    var from: String
    var to: String
}

/// One backward planning request. The server owns all date math.
struct IPadCalendarPlanRequest: Equatable, Sendable {
    /// Recipe version that gives the durations (UUID string).
    var recipeVersionID: String
    /// Ready date as an ISO day (yyyy-MM-dd). The device does not shift it.
    var readyDate: String
}

protocol IPadE32CalendarService: Sendable {
    func loadCalendar(range: IPadCalendarRange) async throws -> IPadScreenSnapshot
    func plan(_ request: IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot
}

enum IPadE32CalendarServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    case invalidRecipeVersion
}

struct LiveIPadE32CalendarService: IPadE32CalendarService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func loadCalendar(range: IPadCalendarRange) async throws -> IPadScreenSnapshot {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.calendar_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(from: range.from, to: range.to)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let title = IPadText.state("calendar")
        return IPadScreenSnapshot(sections: try decodeSections(data, title: title))
    }

    func plan(_ request: IPadCalendarPlanRequest) async throws -> IPadScreenSnapshot {
        let workspaceID = try await requireWorkspace()
        guard let recipeVersionID = UUID(uuidString: request.recipeVersionID) else {
            throw IPadE32CalendarServiceError.invalidRecipeVersion
        }
        let idempotencyKey = UUID().uuidString.lowercased()
        let data = try await capture {
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.calendar_plan(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        body: .json(
                            .init(
                                ready_date: request.readyDate,
                                recipe_version_id: recipeVersionID.uuidString.lowercased()
                            )
                        )
                    )
                )
            }
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let title = "Plan"
        return IPadScreenSnapshot(sections: try decodeSections(data, title: title))
    }
}

private extension LiveIPadE32CalendarService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE32CalendarServiceError.noWorkspace
        }
        return workspaceID
    }

    func capture(
        _ operation: @escaping @Sendable () async throws -> Void
    ) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE32CalendarServiceError.unreadableResponse
        }
        return data
    }

    func decodeSections(_ data: Data, title: String) throws -> [IPadScreenSection] {
        let object = try JSONSerialization.jsonObject(with: data)
        if let page = object as? [String: Any], let section = contractSection(page, title: title) {
            return [section]
        }
        if let array = object as? [[String: Any]] {
            return [section(title: title, objects: array)]
        }
        guard let page = object as? [String: Any] else {
            throw IPadE32CalendarServiceError.unreadableResponse
        }
        let arrays: [(String, [[String: Any]])] = Self.arrayKeys.compactMap { key in
            guard let records = page[key] as? [[String: Any]], !records.isEmpty else {
                return nil
            }
            return (key, records)
        }
        if arrays.isEmpty {
            return [section(title: title, objects: [page])]
        }
        if arrays.count == 1 {
            return [section(title: title, objects: arrays[0].1)]
        }
        return arrays.map { section(title: IPadText.state($0.0), objects: $0.1) }
    }

    /// The two answers of the contract: the batches of a range and the backward plan.
    func contractSection(_ page: [String: Any], title: String) -> IPadScreenSection? {
        if let items = page["items"] as? [[String: Any]], items.allSatisfy({ $0["batch_id"] is String }) {
            return IPadScreenSection(title: title, records: IPadOperatorRows.calendarRecords(items))
        }
        if page["brew_date"] is String {
            return IPadScreenSection(title: title, records: [IPadOperatorRows.planRecord(page)])
        }
        return nil
    }

    func section(title: String, objects: [[String: Any]]) -> IPadScreenSection {
        IPadScreenSection(title: title, records: objects.map(makeRecord))
    }

    func makeRecord(_ object: [String: Any]) -> IPadScreenRecord {
        let id = Self.scalar(object["id"]) ?? UUID().uuidString
        let title = Self.first(object, keys: Self.titleKeys) ?? id
        let summary = Self.first(object, keys: Self.summaryKeys)
        let fields = Self.fieldKeys.compactMap { key -> IPadRecordField? in
            guard let raw = object[key], let value = Self.scalar(raw) else { return nil }
            return IPadRecordField(label: IPadText.fieldLabel(key), value: value)
        }
        return IPadScreenRecord(id: id, title: title, summary: summary, fields: fields)
    }

    static let arrayKeys = [
        "items", "entries", "events", "days", "steps", "milestones", "plan", "schedule",
    ]

    static let titleKeys = [
        "name", "title", "label", "event", "stage", "kind", "code",
    ]

    static let summaryKeys = [
        "status", "kind", "type", "method", "mode", "stage",
    ]

    static let fieldKeys = [
        "id", "date", "start_date", "end_date", "target_date", "day", "stage",
        "status", "kind", "type", "method", "note", "title", "name", "steps",
        "duration", "offset_days", "days_from_target", "batch_id", "recipe_id",
    ]

    static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) { return value }
        }
        return nil
    }

    static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            return value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            return IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            return NumberFormatter.localizedString(from: value, number: .decimal)
        default:
            return nil
        }
    }
}
