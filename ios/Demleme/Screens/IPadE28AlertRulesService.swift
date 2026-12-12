import Foundation

struct AlertRule: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let metric: String
    let comparison: String
    let threshold: Double
    let enabled: Bool
}

struct AlertRuleDraft: Equatable, Sendable {
    var name: String
    var metric: String
    var comparison: String
    var threshold: Double
    var enabled: Bool

    init(
        name: String,
        metric: String,
        comparison: String,
        threshold: Double,
        enabled: Bool
    ) {
        self.name = name
        self.metric = metric
        self.comparison = comparison
        self.threshold = threshold
        self.enabled = enabled
    }

    init(rule: AlertRule) {
        self.init(
            name: rule.name,
            metric: rule.metric,
            comparison: rule.comparison,
            threshold: rule.threshold,
            enabled: rule.enabled
        )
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

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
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
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.alertrule_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                name: draft.name,
                                condition: .init(
                                    metric: draft.metric,
                                    comparison: draft.comparison,
                                    threshold: draft.threshold
                                )
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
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
                            name: draft.name,
                            condition: .init(
                                metric: draft.metric,
                                comparison: draft.comparison,
                                threshold: draft.threshold
                            ),
                            enabled: draft.enabled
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
    static func decodeList(from data: Data) throws -> [AlertRule] {
        let decoder = JSONDecoder()
        if let wrapper = try? decoder.decode(AlertRuleListDTO.self, from: data) {
            return wrapper.rules.map(\.result)
        }
        if let array = try? decoder.decode([AlertRuleDTO].self, from: data) {
            return array.map(\.result)
        }
        throw ProductScreenServiceError.unreadableResponse
    }

    static func decodeRule(from data: Data) throws -> AlertRule {
        let decoder = JSONDecoder()
        if let rule = try? decoder.decode(AlertRuleDTO.self, from: data) {
            return rule.result
        }
        if let envelope = try? decoder.decode(AlertRuleEnvelopeDTO.self, from: data) {
            return envelope.rule.result
        }
        throw ProductScreenServiceError.unreadableResponse
    }
}

private struct AlertRuleListDTO: Decodable {
    let rules: [AlertRuleDTO]
}

private struct AlertRuleEnvelopeDTO: Decodable {
    let rule: AlertRuleDTO
}

private struct AlertRuleDTO: Decodable {
    let id: String
    let name: String
    let metric: String
    let comparison: String
    let threshold: Double
    let enabled: Bool

    private enum CodingKeys: String, CodingKey {
        case id
        case name
        case metric
        case comparison
        case threshold
        case enabled
        case isEnabled = "is_enabled"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        name = try container.decode(String.self, forKey: .name)
        metric = try container.decode(String.self, forKey: .metric)
        comparison = try container.decode(String.self, forKey: .comparison)
        threshold = try container.decode(Double.self, forKey: .threshold)
        if let value = try container.decodeIfPresent(Bool.self, forKey: .enabled) {
            enabled = value
        } else if let value = try container.decodeIfPresent(Bool.self, forKey: .isEnabled) {
            enabled = value
        } else {
            enabled = true
        }
    }

    var result: AlertRule {
        AlertRule(
            id: id,
            name: name,
            metric: metric,
            comparison: comparison,
            threshold: threshold,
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
            metric: draft.metric,
            comparison: draft.comparison,
            threshold: draft.threshold,
            enabled: draft.enabled
        )
    }

    func update(id: String, draft: AlertRuleDraft) async throws -> AlertRule {
        if shouldFail { throw FixtureAlertRulesError.load }
        return AlertRule(
            id: id,
            name: draft.name,
            metric: draft.metric,
            comparison: draft.comparison,
            threshold: draft.threshold,
            enabled: draft.enabled
        )
    }

    func delete(id _: String) async throws {
        if shouldFail { throw FixtureAlertRulesError.load }
    }
}
#endif
