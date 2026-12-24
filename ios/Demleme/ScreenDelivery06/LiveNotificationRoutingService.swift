import Foundation

/// The live E57 service over `notificationpreference_get`, `notificationpreference_put`,
/// `notificationshift_list` and `notificationshift_put`. The device does no calculation.
///
/// The server has no field for "combine events" and stores no escalation chain, so the
/// service leaves them at their defaults.
struct LiveNotificationRoutingService: NotificationRoutingService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let locale: KatalogLocale

    init(api: APIClient, workspace: WorkspaceResolver? = nil, locale: KatalogLocale = .device) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.locale = locale
    }

    func fetch() async throws -> NotificationRoutingModel {
        try await mapped {
            let context = try await requireContext()
            let output = try await api.client.notificationpreference_get(
                .init(path: .init(workspace_id: context.id))
            )
            guard case let .ok(ok) = output else { throw NotificationRoutingServiceError.request(requestID: nil) }
            let preferences = try ok.body.json
            let business = context.mode == "business"
            var shifts: [StoredShift] = []
            if business { shifts = try await storedShifts(workspaceID: context.id).shifts }
            return NotificationRoutingModel(
                mode: business ? .brewery : .home,
                priorities: priorities(),
                combineEvents: false,
                quietHours: Self.quietHours(start: preferences.quiet_start, end: preferences.quiet_end),
                dailySummary: preferences.daily_summary ? preferences.summary_time : "",
                shifts: shifts.map(shift),
                escalations: []
            )
        }
    }

    /// An empty quiet-hours text removes the quiet hours. An empty summary text turns the
    /// daily summary off. The server checks the time values.
    func putPreference(_ write: NotificationPreferenceWrite) async throws {
        try await mapped {
            let context = try await requireContext()
            let quiet = write.quietHours.trimmingCharacters(in: .whitespacesAndNewlines)
            let range = quiet.isEmpty ? nil : try Self.range(quiet)
            let summary = write.dailySummary.trimmingCharacters(in: .whitespacesAndNewlines)
            let body = Components.Schemas.PreferencesBody(
                clear_quiet_hours: quiet.isEmpty ? true : nil,
                daily_summary: !summary.isEmpty,
                quiet_end: range?.end,
                quiet_start: range?.start,
                summary_time: summary.isEmpty ? nil : summary
            )
            let output = try await api.client.notificationpreference_put(
                .init(path: .init(workspace_id: context.id), body: .json(body))
            )
            guard case .ok = output else { throw NotificationRoutingServiceError.request(requestID: nil) }
        }
    }

    /// `notificationshift_put` replaces the full list, so the service reads the list, changes one
    /// shift and writes the list back with `If-Match`. An unchanged shift is not written: only a
    /// workspace manager can write shifts.
    func putShift(_ write: NotificationShiftWrite) async throws {
        try await mapped {
            let context = try await requireContext()
            let stored = try await storedShifts(workspaceID: context.id)
            guard let current = stored.shifts.first(where: { $0.id == write.shift.id }) else {
                throw NotificationRoutingServiceError.request(requestID: nil)
            }
            let range = try Self.range(write.shift.hours)
            let changed = StoredShift(
                id: current.id,
                name: write.shift.name,
                days: current.days,
                start: range.start,
                end: range.end,
                timezone: current.timezone,
                memberIDs: current.memberIDs
            )
            guard changed != current else { return }
            guard let etag = stored.etag else { throw NotificationRoutingServiceError.request(requestID: nil) }
            let list = stored.shifts.map { $0.id == changed.id ? changed : $0 }
            try await replace(list, workspaceID: context.id, etag: etag)
        }
    }
}

private struct StoredShift: Codable, Equatable, Sendable {
    let id: String
    let name: String
    let days: [Int32]
    let start: String
    let end: String
    let timezone: String
    let memberIDs: [String]

    enum CodingKeys: String, CodingKey {
        case id, name, days, start, end, timezone
        case memberIDs = "member_ids"
    }
}

private extension LiveNotificationRoutingService {
    func requireContext() async throws -> WorkspaceContext {
        guard let context = try await workspace.context() else {
            throw NotificationRoutingServiceError.request(requestID: nil)
        }
        return context
    }

    /// Maps a server error to the error type of the store. A `503` is the unavailable error of
    /// the server and shows the failed state with its request id.
    func mapped<Value: Sendable>(_ operation: () async throws -> Value) async throws -> Value {
        do {
            return try await operation()
        } catch {
            guard let apiError = APIError.unwrap(error) else { throw error }
            throw NotificationRoutingServiceError.request(requestID: apiError.requestId)
        }
    }

    func storedShifts(workspaceID: String) async throws -> (shifts: [StoredShift], etag: String?) {
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.notificationshift_list(.init(path: .init(workspace_id: workspaceID)))
        }
        guard case .ok = output, let data = capture.data else {
            throw NotificationRoutingServiceError.request(requestID: nil)
        }
        return (try JSONDecoder().decode([StoredShift].self, from: data), capture.etag)
    }

    func replace(_ shifts: [StoredShift], workspaceID: String, etag: String) async throws {
        let inputs = shifts.map { item in
            Components.Schemas.NotificationShiftInput(
                days: item.days,
                end: item.end,
                id: item.id,
                member_ids: item.memberIDs,
                name: item.name,
                start: item.start,
                timezone: item.timezone
            )
        }
        let key = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: key, ifMatch: etag) {
            try await api.client.notificationshift_put(
                .init(
                    path: .init(workspace_id: workspaceID),
                    headers: .init(Idempotency_hyphen_Key: key, If_hyphen_Match: etag),
                    body: .json(.init(shifts: inputs))
                )
            )
        }
        guard case .ok = output else { throw NotificationRoutingServiceError.request(requestID: nil) }
    }

    func shift(_ stored: StoredShift) -> NotificationShift {
        let count = String(stored.memberIDs.count)
        return NotificationShift(
            id: stored.id,
            name: stored.name,
            hours: "\(stored.start)–\(stored.end)",
            operatorName: locale == .tr ? "\(count) kişi" : "Members: \(count)"
        )
    }

    /// The three fixed priority levels of the concept panel `pane-nt`.
    func priorities() -> [NotificationPriorityRule] {
        let turkish = locale == .tr
        let now = turkish ? "hemen" : "Now"
        return [
            NotificationPriorityRule(
                id: 1,
                name: turkish ? "Acil" : "Urgent",
                detail: turkish
                    ? "zamana duyarlı; sessiz saatte de gelir"
                    : "Time sensitive; also arrives in quiet hours",
                delivery: now
            ),
            NotificationPriorityRule(
                id: 2,
                name: turkish ? "Uyarı" : "Warning",
                detail: turkish
                    ? "normal bildirim; sessiz saatte bekler"
                    : "Normal notification; waits in quiet hours",
                delivery: now
            ),
            NotificationPriorityRule(
                id: 3,
                name: turkish ? "Bilgi" : "Info",
                detail: turkish
                    ? "bildirim gelmez, günlük özete girer"
                    : "No notification; part of the daily summary",
                delivery: turkish ? "özet" : "Summary"
            ),
        ]
    }

    static func quietHours(start: String?, end: String?) -> String {
        guard let start, let end else { return "" }
        return "\(start)–\(end)"
    }

    /// Splits `HH:MM–HH:MM` (en dash or hyphen).
    static func range(_ text: String) throws -> (start: String, end: String) {
        let parts = text.split(whereSeparator: { $0 == "–" || $0 == "-" })
            .map { $0.trimmingCharacters(in: .whitespaces) }
        guard parts.count == 2 else { throw NotificationRoutingServiceError.request(requestID: nil) }
        return (parts[0], parts[1])
    }
}
