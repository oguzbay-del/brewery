import Foundation

/// The checklist template and trigger operations that the iOS screens use.
protocol ChecklistTemplateService: Sendable {
    func templates(search: String, active: Bool?) async throws -> [ChecklistTemplate]
    func template(id: String) async throws -> ChecklistTemplate
    func createTemplate(_ draft: ChecklistTemplateDraft) async throws
    func updateTemplate(id: String, version: Int, draft: ChecklistTemplateDraft) async throws
    func triggers(templateID: String) async throws -> [ChecklistTrigger]
    func trigger(id: String) async throws -> ChecklistTrigger
    func createTrigger(templateID: String, draft: ChecklistTriggerDraft) async throws
    func updateTrigger(_ trigger: ChecklistTrigger, draft: ChecklistTriggerDraft) async throws
}

struct LiveChecklistTemplateService: ChecklistTemplateService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys: RetryKeys = .shared

    private var base: LivePurchasingService {
        LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    func templates(search: String, active: Bool?) async throws -> [ChecklistTemplate] {
        let id = try await base.workspaceID()
        let api = api
        let query = search.nonEmpty
        return try await base.pages(ChecklistTemplate.self) { cursor in
            let output = try await api.client.checklisttemplate_list(
                .init(path: .init(workspace_id: id), query: .init(q: query, active: active, limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }.items
    }

    func template(id templateID: String) async throws -> ChecklistTemplate {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.checklisttemplate_get(.init(path: .init(workspace_id: id, id: templateID)))
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try base.decode(ChecklistTemplate.self, from: capture)
    }

    func triggers(templateID: String) async throws -> [ChecklistTrigger] {
        let id = try await base.workspaceID()
        let api = api
        return try await base.pages(ChecklistTrigger.self) { cursor in
            let output = try await api.client.checklisttrigger_list(
                .init(path: .init(workspace_id: id), query: .init(template_id: templateID, limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }.items
    }

    func trigger(id triggerID: String) async throws -> ChecklistTrigger {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.checklisttrigger_get(.init(path: .init(workspace_id: id, id: triggerID)))
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try base.decode(ChecklistTrigger.self, from: capture)
    }
}
