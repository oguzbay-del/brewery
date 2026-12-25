import Foundation

// Live adapters of the iPhone compact screens E15, E19, E20, E22, E25 and E61.
// Each adapter reads the server values and makes display text. It does no calculation.

/// Loads one compact iPhone screen from the live API.
protocol PhonePresentationLoading: Sendable {
    func load() async throws -> PhoneCompactPresentation
}

/// Writes the complete-task action of E19. The view calls it after a tap.
protocol PhoneTodayTaskCompleting: Sendable {
    func complete(_ action: PhoneCompactAction) async throws
}

enum PhoneLiveAdapterError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    case unknownTask
}

/// Shared read helpers of the live adapters.
enum PhoneLiveRead {
    static func workspaceID(_ workspace: WorkspaceResolver) async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw PhoneLiveAdapterError.noWorkspace
        }
        return workspaceID
    }

    /// Runs `operation` and returns the raw body of its success response. When only the typed
    /// decode fails (for example a date with fraction digits), the raw body is still used.
    static func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await operation()
            }
        } catch {
            guard APIError.unwrap(error) == nil, !(error is URLError), let data = response.data else {
                throw error
            }
            return data
        }
        guard let data = response.data else { throw PhoneLiveAdapterError.unreadableResponse }
        return data
    }

    static func object(_ data: Data) throws -> [String: Any] {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw PhoneLiveAdapterError.unreadableResponse
        }
        return object
    }

    static func items(_ data: Data) throws -> [[String: Any]] {
        guard let items = try object(data)["items"] as? [[String: Any]] else {
            throw PhoneLiveAdapterError.unreadableResponse
        }
        return items
    }

    static func text(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            value.isEmpty ? nil : value
        case let value as NSNumber:
            UiText.number(value.doubleValue)
        default:
            nil
        }
    }

    /// An RFC 3339 time, with or without fraction digits.
    static func date(_ value: Any?) -> Date? {
        guard let text = value as? String else { return nil }
        let precise = ISO8601DateFormatter()
        precise.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = precise.date(from: text) { return date }
        return ISO8601DateFormatter().date(from: text)
    }

    static func time(_ value: Any?) -> String? {
        date(value)?.formatted(date: .omitted, time: .shortened)
    }

    static func dateTime(_ value: Any?) -> String? {
        date(value)?.formatted(date: .abbreviated, time: .shortened)
    }

    static func dateTime(_ value: Date) -> String {
        value.formatted(date: .abbreviated, time: .shortened)
    }

    /// A server code as words when the catalog has no text for it (`caustic-rinse` gives `Caustic rinse`).
    static func words(_ code: String) -> String {
        let spaced = code.replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ")
        return spaced.prefix(1).uppercased() + spaced.dropFirst()
    }
}

// MARK: - E19 Today

/// E19 (`pane-td`) on the iPhone: `today_get`. A due task gets the complete-task action, which
/// writes `batchstep_update` with the step version as `If-Match`.
struct LivePhoneE19Loader: PhonePresentationLoading, PhoneTodayTaskCompleting {
    let api: APIClient
    let workspace: WorkspaceResolver
    let steps: any BrewDayService
    var now: @Sendable () -> Date = { Date() }

    init(api: APIClient, workspace: WorkspaceResolver, steps: (any BrewDayService)? = nil) {
        self.api = api
        self.workspace = workspace
        self.steps = steps ?? LiveBrewDayService(api: api, workspace: workspace)
    }

    func load() async throws -> PhoneCompactPresentation {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.today_get(.init(path: .init(workspace_id: workspaceID)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try Self.presentation(PhoneLiveRead.object(data))
    }

    /// Reads the step version first, so that the write does not overwrite a newer change.
    func complete(_ action: PhoneCompactAction) async throws {
        guard let task = Self.task(from: action.id) else { throw PhoneLiveAdapterError.unknownTask }
        let current = try await steps.steps(batchID: task.batchID)
        guard let step = current.first(where: { $0.id.lowercased() == task.stepID.lowercased() }) else {
            throw PhoneLiveAdapterError.unknownTask
        }
        let change = BrewDayStepChange(stepID: step.id, status: .done, at: now())
        _ = try await steps.updateStep(batchID: task.batchID, change: change, version: step.version)
    }

    /// The action id is `task:<batch id>:<step id>`.
    static func actionID(batchID: String, stepID: String) -> String {
        "task:\(batchID):\(stepID)"
    }

    static func task(from actionID: String) -> (batchID: String, stepID: String)? {
        let parts = actionID.split(separator: ":").map(String.init)
        guard parts.count == 3, parts[0] == "task", !parts[1].isEmpty, !parts[2].isEmpty else { return nil }
        return (parts[1], parts[2])
    }

    static func presentation(_ object: [String: Any]) -> PhoneCompactPresentation {
        let tasks = taskRows(object["due_tasks"] as? [[String: Any]] ?? [])
        let sections = [
            PhoneCompactSection(id: "due_tasks", title: PhoneMoreText.text("today_due_tasks"), fields: tasks.fields),
            PhoneCompactSection(
                id: "brew_days",
                title: PhoneMoreText.text("today_brew_days"),
                fields: brewDayFields(object["brew_days"] as? [[String: Any]] ?? [])
            ),
            PhoneCompactSection(
                id: "active_batches",
                title: PhoneMoreText.text("today_batches"),
                fields: batchFields(object["active_batches"] as? [[String: Any]] ?? [])
            ),
            PhoneCompactSection(
                id: "notifications",
                title: PhoneMoreText.text("today_notes"),
                fields: noteFields(object["notifications"] as? [[String: Any]] ?? [])
            ),
        ].filter { !$0.fields.isEmpty }
        return PhoneCompactPresentation(
            screen: .e19,
            title: PhoneMoreText.title(.e19),
            sections: sections,
            actions: tasks.actions
        )
    }

    private static func taskRows(
        _ rows: [[String: Any]]
    ) -> (fields: [PhoneCompactField], actions: [PhoneCompactAction]) {
        var fields: [PhoneCompactField] = []
        var actions: [PhoneCompactAction] = []
        for item in rows {
            guard let batchID = item["batch_id"] as? String, let stepID = item["step_id"] as? String else { continue }
            let kind = PhoneMoreText.stepKind(item["kind"] as? String ?? "")
            let time = PhoneLiveRead.time(item["due_at"]) ?? ""
            fields.append(PhoneCompactField(id: "task.\(stepID)", label: kind, value: time))
            actions.append(
                PhoneCompactAction(
                    id: actionID(batchID: batchID, stepID: stepID),
                    title: PhoneMoreText.text("complete_task", ["task": kind, "time": time]),
                    systemImage: "checkmark.circle",
                    capability: .completeTodayTask
                )
            )
        }
        return (fields, actions)
    }

    private static func brewDayFields(_ rows: [[String: Any]]) -> [PhoneCompactField] {
        rows.compactMap { item -> PhoneCompactField? in
            guard let batchID = item["batch_id"] as? String else { return nil }
            let name = PhoneLiveRead.text(item["recipe_name"]) ?? batchID
            let detail = [PhoneLiveRead.time(item["planned_at"]), PhoneLiveRead.text(item["next_step"])]
                .compactMap(\.self).joined(separator: " · ")
            return PhoneCompactField(id: "brew.\(batchID)", label: name, value: detail)
        }
    }

    private static func batchFields(_ rows: [[String: Any]]) -> [PhoneCompactField] {
        rows.compactMap { item -> PhoneCompactField? in
            guard let batchID = item["batch_id"] as? String else { return nil }
            let stage = item["stage"] as? String ?? ""
            let label = UiText.text("batches.\(stage)", fallback: PhoneLiveRead.words(stage))
            let next = PhoneLiveRead.dateTime(item["next_step_due_at"]) ?? ""
            return PhoneCompactField(id: "batch.\(batchID)", label: label, value: next)
        }
    }

    private static func noteFields(_ rows: [[String: Any]]) -> [PhoneCompactField] {
        rows.compactMap { item -> PhoneCompactField? in
            guard let id = item["id"] as? String else { return nil }
            let key = item["title"] as? String ?? ""
            let kind = item["kind"] as? String ?? ""
            let title = UiText.text(key, fallback: PhoneLiveRead.words(kind))
            let time = PhoneLiveRead.time(item["created_at"]) ?? ""
            return PhoneCompactField(id: "note.\(id)", label: title, value: time)
        }
    }
}

// MARK: - E20 approvals (read only)

/// E20 (`pane-ap`) on the iPhone: the approval queue as a read-only list. Approve and release
/// stay on the iPad and the web (plan › iPhone kapsamı).
struct LivePhoneE20Loader: PhonePresentationLoading {
    let service: any IPadE20ApprovalService

    func load() async throws -> PhoneCompactPresentation {
        Self.presentation(try await service.pendingVersions())
    }

    static func presentation(_ versions: [IPadE20PendingVersion]) -> PhoneCompactPresentation {
        let groups = ["in_review", "approved"]
        let sections = groups.compactMap { state -> PhoneCompactSection? in
            let fields = versions.filter { $0.status == state }.map(field)
            guard !fields.isEmpty else { return nil }
            return PhoneCompactSection(id: state, title: PhoneMoreText.text("approval_\(state)"), fields: fields)
        }
        let other = versions.filter { !groups.contains($0.status) }.map(field)
        let otherSection = other.isEmpty
            ? []
            : [PhoneCompactSection(id: "other", title: PhoneMoreText.title(.e20), fields: other)]
        return PhoneCompactPresentation(
            screen: .e20,
            title: PhoneMoreText.title(.e20),
            sections: sections + otherSection,
            actions: []
        )
    }

    private static func field(_ version: IPadE20PendingVersion) -> PhoneCompactField {
        let name = version.recipeName.isEmpty ? version.id : version.recipeName
        let label = version.version.isEmpty ? name : "\(name) · v\(version.version)"
        return PhoneCompactField(
            id: version.id,
            label: label,
            value: PhoneLiveRead.dateTime(version.updatedAt) ?? ""
        )
    }
}

// MARK: - E25 yeast (read only)

/// E25 (`pane-ym`) on the iPhone: `yeast_harvest_list` as a read-only list.
struct LivePhoneE25Loader: PhonePresentationLoading {
    let service: any YeastHarvestService

    func load() async throws -> PhoneCompactPresentation {
        Self.presentation(try await service.list())
    }

    static func presentation(_ harvests: [IPadE25YeastHarvest]) -> PhoneCompactPresentation {
        let generation = UiText.text("yeast.generation_short", fallback: "Gen.")
        let fields = harvests.map { harvest in
            var value = [UiText.quantity(harvest.amountMl, unitCode: "ml")]
            if let viability = harvest.viabilityPct {
                value.append(UiText.quantity(viability, unitCode: "pct"))
            }
            return PhoneCompactField(
                id: harvest.id,
                label: "\(generation) \(harvest.generation) · \(PhoneLiveRead.dateTime(harvest.harvestedAt))",
                value: value.joined(separator: " · ")
            )
        }
        let sections = fields.isEmpty
            ? []
            : [PhoneCompactSection(id: "harvests", title: PhoneMoreText.text("yeast_harvests"), fields: fields)]
        return PhoneCompactPresentation(screen: .e25, title: PhoneMoreText.title(.e25), sections: sections, actions: [])
    }
}

// MARK: - E22 CIP records

/// E22 (`pane-cip`) on the iPhone: the list of `cip_log_list`. `PhoneCipScreen` adds the record
/// form (`cip_log_create`). The packaging record is not in iPhone scope.
struct LivePhoneE22Loader: PhonePresentationLoading {
    let api: APIClient
    let workspace: WorkspaceResolver

    func load() async throws -> PhoneCompactPresentation {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.cip_log_list(.init(path: .init(workspace_id: workspaceID)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return Self.presentation(try PhoneLiveRead.items(data))
    }

    static func presentation(_ items: [[String: Any]]) -> PhoneCompactPresentation {
        let fields = items.compactMap { item -> PhoneCompactField? in
            guard let id = item["id"] as? String else { return nil }
            let program = PhoneLiveRead.text(item["program"]).map(PhoneLiveRead.words) ?? id
            let chemical = PhoneLiveRead.text(item["chemical"])
            let result = (item["result"] as? String).map { PhoneMoreText.text("cip_result_\($0)") }
            let steps = (item["steps"] as? [[String: Any]] ?? [])
                .compactMap { ($0["kind"] as? String).map(CipStep.name) }
            let started = PhoneLiveRead.dateTime(item["started_at"])
            return PhoneCompactField(
                id: id,
                label: [program, chemical].compactMap(\.self).joined(separator: " · "),
                value: ([result, started].compactMap(\.self) + steps).joined(separator: " · ")
            )
        }
        let sections = fields.isEmpty
            ? []
            : [PhoneCompactSection(id: "cip_runs", title: PhoneMoreText.text("cip_runs"), fields: fields)]
        return PhoneCompactPresentation(screen: .e22, title: PhoneMoreText.title(.e22), sections: sections, actions: [])
    }
}

// MARK: - E15 batch summary

/// E15 (`pane-bs`) on the iPhone: `batch_summary` with the server values. The tasting note opens
/// from the batch menu (`TastingNoteView`). The calibration suggestion is a separate section
/// (`CalibrationSuggestionSection`), so this list has no action.
struct LivePhoneE15Loader: PhonePresentationLoading {
    let service: any IPadE15BatchSummaryService
    let batchID: String

    func load() async throws -> PhoneCompactPresentation {
        Self.presentation(try await service.summary(batchID: batchID))
    }

    static func presentation(_ summary: IPadE15BatchSummary) -> PhoneCompactPresentation {
        var fields = summary.metrics.map { metric in
            PhoneCompactField(
                id: metric.id,
                label: UiText.text("batch.metric.\(metric.id)", fallback: metric.id),
                value: value(metric)
            )
        }
        if let steps = summary.steps {
            fields.append(
                PhoneCompactField(
                    id: "steps",
                    label: PhoneMoreText.text("summary_steps"),
                    value: "\(steps.done)/\(steps.total)"
                )
            )
        }
        let sections = fields.isEmpty ? [] : [PhoneCompactSection(id: "summary", title: summary.title, fields: fields)]
        return PhoneCompactPresentation(screen: .e15, title: summary.title, sections: sections, actions: [])
    }

    /// The actual value, or the plan value when there is no actual value. Plan and difference are
    /// the server values; the client does not calculate them.
    private static func value(_ metric: IPadE15Metric) -> String {
        guard let shown = metric.actual ?? metric.planned else { return "–" }
        var parts = [UiText.quantity(shown, unitCode: metric.unitCode)]
        if metric.actual != nil, let planned = metric.planned {
            parts.append("\(PhoneMoreText.text("summary_plan")) \(UiText.quantity(planned, unitCode: metric.unitCode))")
        }
        if let difference = metric.difference {
            let text = UiText.quantity(difference, unitCode: metric.unitCode)
            parts.append("\(PhoneMoreText.text("summary_difference")) \(text)")
        }
        return parts.joined(separator: " · ")
    }
}

// MARK: - E61 notification inbox

/// The notification inbox of E61: list and the three actions of `notification_action`.
protocol PhoneNotificationsLoading: Sendable {
    func items(history: Bool) async throws -> [PhoneNotificationItem]
    func perform(notificationID: String, action: String) async throws
}

/// E61 (`pane-bk`) on the iPhone: `notification_list` and `notification_action`. Open and snoozed
/// notifications are active; the other states are history. The server checks the recipient.
struct LivePhoneE61Service: PhoneNotificationsLoading {
    let api: APIClient
    let workspace: WorkspaceResolver

    static let activeStates: Set<String> = ["open", "snoozed"]
    static let actions = ["approve", "postpone", "ignore"]

    func items(history: Bool) async throws -> [PhoneNotificationItem] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        var query = Operations.notification_list.Input.Query()
        query.limit = 100
        let requestQuery = query
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.notification_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return Self.items(try PhoneLiveRead.items(data), history: history)
    }

    func perform(notificationID: String, action: String) async throws {
        guard Self.actions.contains(action) else { throw PhoneLiveAdapterError.unknownTask }
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        _ = try await PhoneLiveRead.capture {
            let output = try await api.client.notification_action(
                .init(
                    path: .init(workspace_id: workspaceID, id: notificationID),
                    body: .json(.init(action: action))
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    static func items(_ rows: [[String: Any]], history: Bool) -> [PhoneNotificationItem] {
        rows.compactMap { row -> PhoneNotificationItem? in
            guard let id = row["id"] as? String else { return nil }
            let status = row["status"] as? String ?? ""
            let isActive = activeStates.contains(status)
            guard isActive != history else { return nil }
            let kind = row["kind"] as? String ?? ""
            let key = row["text_key"] as? String ?? ""
            let priority = (row["priority"] as? NSNumber)?.intValue ?? 2
            var subtitle = [PhoneLiveRead.dateTime(row["created_at"]) ?? ""]
            if !isActive || status == "snoozed" {
                subtitle.append(PhoneMoreText.text("notification_state_\(status)"))
            }
            return PhoneNotificationItem(
                id: id,
                title: UiText.text(key, fallback: PhoneLiveRead.words(kind)),
                subtitle: subtitle.filter { !$0.isEmpty }.joined(separator: " · "),
                systemImage: priority == 1 ? "exclamationmark.triangle.fill" : "bell",
                isUnread: status == "open",
                actions: isActive ? actionButtons : []
            )
        }
    }

    private static var actionButtons: [PhoneNotificationAction] {
        [
            PhoneNotificationAction(
                id: "approve",
                title: PhoneMoreText.text("notification_approve"),
                systemImage: "checkmark",
                role: .normal
            ),
            PhoneNotificationAction(
                id: "postpone",
                title: PhoneMoreText.text("notification_postpone"),
                systemImage: "clock",
                role: .normal
            ),
            PhoneNotificationAction(
                id: "ignore",
                title: PhoneMoreText.text("notification_ignore"),
                systemImage: nil,
                role: .destructive
            ),
        ]
    }
}
