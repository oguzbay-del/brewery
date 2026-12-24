import Foundation
import OpenAPIRuntime

/// Condition keys follow the server `Condition` (`schema_version` 1).
enum AlertRuleChoices {
    static let schemaVersion = 1
    static let measurements = [
        "sg", "temp_c", "ph", "pressure_bar", "volume_l", "abv_pct", "battery_v", "signal_dbm",
    ]
    static let operators = ["gt", "gte", "lt", "lte"]
    static let defaultCooldownMin = 60
}

struct AlertRule: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let measurement: String
    let op: String
    let value: Double
    let cooldownMin: Int
    let enabled: Bool
}

struct AlertRuleDraft: Equatable, Sendable {
    var name: String
    var measurement: String
    var op: String
    var value: Double
    var cooldownMin: Int
    var enabled: Bool

    init(
        name: String,
        measurement: String,
        op: String,
        value: Double,
        cooldownMin: Int = AlertRuleChoices.defaultCooldownMin,
        enabled: Bool
    ) {
        self.name = name
        self.measurement = measurement
        self.op = op
        self.value = value
        self.cooldownMin = cooldownMin
        self.enabled = enabled
    }

    init(rule: AlertRule) {
        self.init(
            name: rule.name,
            measurement: rule.measurement,
            op: rule.op,
            value: rule.value,
            cooldownMin: rule.cooldownMin,
            enabled: rule.enabled
        )
    }

    /// The condition object of the request body. The keys are server field names.
    var condition: OpenAPIObjectContainer {
        var container = OpenAPIObjectContainer()
        let values: [String: (any Sendable)?] = [
            "schema_version": AlertRuleChoices.schemaVersion,
            "measurement": measurement,
            "op": op,
            "value": value,
            "cooldown_min": cooldownMin,
        ]
        container.value = values
        return container
    }
}

protocol AlertRulesService: Sendable {
    func list() async throws -> [AlertRule]
    func create(_ draft: AlertRuleDraft) async throws -> AlertRule
    func update(id: String, draft: AlertRuleDraft) async throws -> AlertRule
    func delete(id: String) async throws
}

struct LiveAlertRulesService: AlertRulesService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func list() async throws -> [AlertRule] {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.alertrule_list(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try AlertRuleDecoding.decodeList(from: data)
    }

    func create(_ draft: AlertRuleDraft) async throws -> AlertRule {
        let workspaceID = try await requireWorkspace()
        let body = Components.Schemas.NewAlertRule(condition: draft.condition, name: draft.name)
        let signature = try RetryKeys.Signature(operation: "alertrule_create", workspaceID: workspaceID, body: body)
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.alertrule_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output, let data = capture.data else {
                throw ProductScreenServiceError.unreadableResponse
            }
            return data
        }
        return try AlertRuleDecoding.decodeRule(from: data)
    }

    func update(id: String, draft: AlertRuleDraft) async throws -> AlertRule {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.alertrule_update(
                .init(
                    path: .init(workspace_id: workspaceID, id: id),
                    body: .json(
                        .init(
                            condition: draft.condition,
                            enabled: draft.enabled,
                            name: draft.name
                        )
                    )
                )
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try AlertRuleDecoding.decodeRule(from: data)
    }

    func delete(id: String) async throws {
        let workspaceID = try await requireWorkspace()
        let output = try await api.client.alertrule_delete(
            .init(path: .init(workspace_id: workspaceID, id: id))
        )
        guard case .noContent = output else {
            throw ProductScreenServiceError.unreadableResponse
        }
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        return workspaceID
    }
}

enum AlertRuleDecoding {
    /// The list response is a bare array of `AlertRule`.
    static func decodeList(from data: Data) throws -> [AlertRule] {
        do {
            return try JSONDecoder().decode([AlertRuleDTO].self, from: data).map(\.result)
        } catch {
            throw ProductScreenServiceError.unreadableResponse
        }
    }

    static func decodeRule(from data: Data) throws -> AlertRule {
        do {
            return try JSONDecoder().decode(AlertRuleDTO.self, from: data).result
        } catch {
            throw ProductScreenServiceError.unreadableResponse
        }
    }
}

private struct AlertRuleConditionDTO: Decodable {
    let measurement: String
    let op: String
    let value: Double
    let cooldownMin: Int?

    private enum CodingKeys: String, CodingKey {
        case measurement, op, value
        case cooldownMin = "cooldown_min"
    }
}

private struct AlertRuleDTO: Decodable {
    let id: String
    let name: String
    let condition: AlertRuleConditionDTO
    let enabled: Bool

    var result: AlertRule {
        AlertRule(
            id: id,
            name: name,
            measurement: condition.measurement,
            op: condition.op,
            value: condition.value,
            cooldownMin: condition.cooldownMin ?? AlertRuleChoices.defaultCooldownMin,
            enabled: enabled
        )
    }
}

#if DEBUG
enum FixtureAlertRulesError: Error, Sendable {
    case load
}

struct FixtureAlertRulesService: AlertRulesService {
    var rules: [AlertRule] = []
    var shouldFail = false

    func list() async throws -> [AlertRule] {
        if shouldFail { throw FixtureAlertRulesError.load }
        return rules
    }

    func create(_ draft: AlertRuleDraft) async throws -> AlertRule {
        if shouldFail { throw FixtureAlertRulesError.load }
        return AlertRule(
            id: UUID().uuidString,
            name: draft.name,
            measurement: draft.measurement,
            op: draft.op,
            value: draft.value,
            cooldownMin: draft.cooldownMin,
            enabled: draft.enabled
        )
    }

    func update(id: String, draft: AlertRuleDraft) async throws -> AlertRule {
        if shouldFail { throw FixtureAlertRulesError.load }
        return AlertRule(
            id: id,
            name: draft.name,
            measurement: draft.measurement,
            op: draft.op,
            value: draft.value,
            cooldownMin: draft.cooldownMin,
            enabled: draft.enabled
        )
    }

    func delete(id _: String) async throws {
        if shouldFail { throw FixtureAlertRulesError.load }
    }
}
#endif
