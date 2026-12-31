import Foundation

/// The checklist filling operations that the iOS screens use.
protocol ChecklistFillService: Sendable {
    func work() async throws -> ChecklistWork
    func run(id: String) async throws -> ChecklistRun
    /// Starts a checklist from a task or from a template. Returns the id of the checklist.
    func start(taskID: String?, templateID: String?, subject: String) async throws -> String
    func answer(runID: String, version: Int, answers: [ChecklistAnswerValue]) async throws -> ChecklistRun
    func addPhoto(_ jpeg: Data, runID: String) async throws -> String
    func finish(runID: String, version: Int, complete: Bool) async throws -> ChecklistRun
    func cancelTask(id: String, version: Int) async throws
    func raiseEvent(type: String, subject: String) async throws
}

struct LiveChecklistFillService: ChecklistFillService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys: RetryKeys = .shared

    var base: LivePurchasingService {
        LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    func work() async throws -> ChecklistWork {
        let id = try await base.workspaceID()
        let api = api
        let tasks = try await base.pages(ChecklistTask.self) { cursor in
            let output = try await api.client.checklisttask_list(
                .init(path: .init(workspace_id: id), query: .init(status: "open", limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }.items
        let runs = try await base.pages(ChecklistRun.self) { cursor in
            let output = try await api.client.checklistrun_list(
                .init(path: .init(workspace_id: id), query: .init(status: "in_progress", limit: 100, cursor: cursor))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }.items
        let templates = LiveChecklistTemplateService(api: api, workspace: workspace)
        let active = (try? await templates.templates(search: "", active: true)) ?? []
        return ChecklistWork(tasks: tasks, runs: runs, templates: active)
    }

    func run(id runID: String) async throws -> ChecklistRun {
        let id = try await base.workspaceID()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.checklistrun_get(.init(path: .init(workspace_id: id, id: runID)))
        }
        guard case .ok = output else { throw PurchasingServiceError.unreadableResponse }
        return try base.decode(ChecklistRun.self, from: capture)
    }

    func addPhoto(_ jpeg: Data, runID: String) async throws -> String {
        try await LiveIPadE15FollowUpService(api: api, workspace: workspace, retryKeys: retryKeys)
            .uploadPhoto(jpeg, recordKind: "checklist_run", recordID: runID)
    }
}
