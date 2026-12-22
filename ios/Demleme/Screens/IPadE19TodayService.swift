import Foundation

protocol IPadE19TodayService: Sendable {
    func today() async throws -> IPadScreenSnapshot
}

enum IPadE19TodayServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE19TodayService: IPadE19TodayService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func today() async throws -> IPadScreenSnapshot {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE19TodayServiceError.noWorkspace
        }
        let data = try await capture {
            let output = try await api.client.today_get(
                .init(path: .init(workspace_id: workspaceID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.decode(data)
    }
}

extension LiveIPadE19TodayService {
    // The server aggregate (`OperatorToday`) is the single source. This function is the only
    // place that reads the wire field names, in one reviewable boundary. The unread
    // notifications are in the field `notifications`; the section keeps its title key
    // `unread_notifications`.
    static func decode(_ data: Data) throws -> IPadScreenSnapshot {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw IPadE19TodayServiceError.unreadableResponse
        }
        let sections = [
            section(named: "brew_days", in: object),
            section(named: "active_batches", in: object),
            section(named: "due_tasks", in: object),
            section(named: "notifications", titleName: "unread_notifications", in: object) { row in
                // `title` is a catalog text key (`OperatorNotification`).
                guard let key = row["title"] as? String, !key.isEmpty else { return nil }
                let kind = (row["kind"] as? String ?? "").replacingOccurrences(of: "_", with: " ")
                return UiText.text(key, fallback: kind.isEmpty ? key : kind)
            },
        ]
        return IPadScreenSnapshot(sections: sections)
    }

    private static func section(
        named name: String,
        titleName: String? = nil,
        in object: [String: Any],
        displayTitle: ([String: Any]) -> String? = { _ in nil }
    ) -> IPadScreenSection {
        let list: [[String: Any]]
        if let direct = object[name] as? [[String: Any]] {
            list = direct
        } else if let aggregate = object["aggregate"] as? [String: Any],
                  let nested = aggregate[name] as? [[String: Any]] {
            list = nested
        } else {
            list = []
        }
        let records = list.compactMap { IPadScreenRecord($0, displayTitle: displayTitle($0)) }
        return IPadScreenSection(
            title: IPadE19TodayText.section(titleName ?? name),
            records: records
        )
    }
}

private extension LiveIPadE19TodayService {
    private func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE19TodayServiceError.unreadableResponse
        }
        return data
    }
}

/// Localized text for the Today screen. Keys are the placeholder values that
/// #849 fills in the catalog; the fallback keeps the screen correct until then.
enum IPadE19TodayText {
    static var title: String {
        string("today.title", fallback: "Today")
    }

    static var loading: String {
        string("state.loading", fallback: "Loading")
    }

    static var emptyTitle: String {
        string("today.empty.title", fallback: "Nothing is due")
    }

    static var emptyMessage: String {
        string("today.empty.message", fallback: "No brew days, batches or tasks are due today.")
    }

    static var errorTitle: String {
        string("state.error", fallback: "Could not load Today")
    }

    static var retry: String {
        string("action.retry", fallback: "Try again")
    }

    static var noItems: String {
        string("today.no_items", fallback: "No items")
    }

    static func failure(_ failure: IPadScreenFailure, locale: KatalogLocale = .device) -> String {
        switch failure {
        case .signInRequired:
            return string("state.sign_in_required", fallback: "Sign in to see Today", locale: locale)
        case .forbidden:
            return string(
                "state.forbidden",
                fallback: "You do not have access to this workspace",
                locale: locale
            )
        case .noWorkspace:
            return string("state.no_workspace", fallback: "No workspace found", locale: locale)
        case .unavailable:
            return string("state.unavailable", fallback: "The server is unavailable", locale: locale)
        case .request:
            return string(
                "state.request",
                fallback: "The server could not complete the request",
                locale: locale
            )
        }
    }

    static func section(_ name: String, locale: KatalogLocale = .device) -> String {
        string("today.section.\(name)", fallback: fallbackForSection(name), locale: locale)
    }

    private static func fallbackForSection(_ name: String) -> String {
        switch name {
        case "brew_days": return "Brew days"
        case "active_batches": return "Active batches"
        case "due_tasks": return "Due tasks"
        case "unread_notifications": return "Unread notifications"
        default: return name.replacingOccurrences(of: "_", with: " ").capitalized
        }
    }

    private static func string(
        _ key: String,
        fallback: String,
        locale: KatalogLocale = .device
    ) -> String {
        UiText.text(key, locale: locale, fallback: fallback)
    }
}
