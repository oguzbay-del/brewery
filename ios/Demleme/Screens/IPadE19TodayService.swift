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
        let names = await batchNames(workspaceID)
        return try Self.decode(data, batchNames: names)
    }
}

extension LiveIPadE19TodayService {
    // The server aggregate (`OperatorToday`) is the single source. This function is the only
    // place that reads the wire field names, in one reviewable boundary. The unread
    // notifications are in the field `notifications`; the section keeps its title key
    // `unread_notifications`.
    static func decode(
        _ data: Data,
        batchNames: [String: String] = [:],
        locale: KatalogLocale = .device
    ) throws -> IPadScreenSnapshot {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw IPadE19TodayServiceError.unreadableResponse
        }
        func rows(_ name: String) -> [[String: Any]] {
            object[name] as? [[String: Any]] ?? []
        }
        func section(_ name: String, _ records: [IPadScreenRecord]) -> IPadScreenSection {
            IPadScreenSection(title: IPadE19TodayText.section(name, locale: locale), records: records)
        }
        // A brew day of today carries the recipe name; it fills a gap in the batch list.
        var names = batchNames
        for row in rows("brew_days") {
            guard let id = row["batch_id"] as? String, let name = row["recipe_name"] as? String else { continue }
            names[id] = names[id] ?? name
        }
        let notifications = rows("notifications").compactMap { row -> IPadScreenRecord? in
            // `title` is a catalog text key (`OperatorNotification`).
            var title: String?
            if let key = row["title"] as? String, !key.isEmpty {
                let kind = (row["kind"] as? String ?? "").replacingOccurrences(of: "_", with: " ")
                title = UiText.text(key, locale: locale, fallback: kind.isEmpty ? key : kind)
            }
            return IPadScreenRecord(row, displayTitle: title)
        }
        return IPadScreenSnapshot(sections: [
            section("brew_days", IPadOperatorRows.brewDays(rows("brew_days"), locale: locale)),
            section("active_batches", IPadOperatorRows.activeBatches(
                rows("active_batches"), names: names, locale: locale
            )),
            section("due_tasks", IPadOperatorRows.dueTasks(rows("due_tasks"), names: names, locale: locale)),
            section("unread_notifications", notifications),
        ])
    }
}

private extension LiveIPadE19TodayService {
    /// The names are optional. Without them the screen shows the short batch identifier.
    func batchNames(_ workspaceID: String) async -> [String: String] {
        var query = Operations.batch_list.Input.Query()
        query.limit = 100
        let requestQuery = query
        let data = try? await capture {
            let output = try await api.client.batch_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return data.map(IPadOperatorRows.batchNames) ?? [:]
    }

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

/// Text of the Today screen as Turkish and English pairs.
enum IPadE19TodayText {
    static var title: String { text("title", tr: "Bugün", en: "Today") }

    static var loading: String { text("loading", tr: "Yükleniyor", en: "Loading") }

    static var emptyTitle: String { text("empty.title", tr: "Zamanı gelen iş yok", en: "Nothing is due") }

    static var emptyMessage: String {
        text(
            "empty.message",
            tr: "Bugün demleme günü, parti veya görev yok.",
            en: "No brew days, batches or tasks are due today."
        )
    }

    static var errorTitle: String { text("error", tr: "Bugün yüklenemedi", en: "Could not load Today") }

    static var retry: String { text("retry", tr: "Yeniden dene", en: "Try again") }

    static var noItems: String { text("no_items", tr: "Kayıt yok", en: "No items") }

    static func failure(_ failure: IPadScreenFailure, locale: KatalogLocale = .device) -> String {
        switch failure {
        case .signInRequired:
            return text("sign_in_required", tr: "Bugün için oturum aç", en: "Sign in to see Today", locale: locale)
        case .forbidden:
            return text(
                "forbidden",
                tr: "Bu çalışma alanına erişimin yok",
                en: "You do not have access to this workspace",
                locale: locale
            )
        case .noWorkspace:
            return text("no_workspace", tr: "Çalışma alanı bulunamadı", en: "No workspace found", locale: locale)
        case .unavailable:
            return text("unavailable", tr: "Sunucuya ulaşılamıyor", en: "The server is unavailable", locale: locale)
        case .request:
            return text(
                "request",
                tr: "Sunucu isteği tamamlayamadı",
                en: "The server could not complete the request",
                locale: locale
            )
        }
    }

    static func section(_ name: String, locale: KatalogLocale = .device) -> String {
        let values: [String: (tr: String, en: String)] = [
            "brew_days": ("Demleme günleri", "Brew days"),
            "active_batches": ("Aktif partiler", "Active batches"),
            "due_tasks": ("Zamanı gelen işler", "Due tasks"),
            "unread_notifications": ("Okunmamış bildirimler", "Unread notifications"),
        ]
        let value = values[name] ?? (tr: "Kayıtlar", en: "Records")
        return text("section.\(name)", tr: value.tr, en: value.en, locale: locale)
    }

    private static func text(
        _ key: String,
        tr: String,
        en: String,
        locale: KatalogLocale = .device
    ) -> String {
        UiText.text("today.ipad.\(key)", locale: locale, fallback: locale == .tr ? tr : en)
    }
}
