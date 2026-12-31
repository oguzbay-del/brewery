import Foundation

extension LiveChecklistFillService {
    func start(taskID: String?, templateID: String?, subject: String) async throws -> String {
        let id = try await base.workspaceID()
        let body = Components.Schemas.NewChecklistRun(
            subject: taskID == nil ? subject.nonEmpty : nil,
            task_id: taskID,
            template_id: templateID
        )
        let signature = try RetryKeys.Signature(operation: "checklistrun_create", workspaceID: id, body: body)
        let api = api
        let base = base
        return try await retryKeys.perform(signature) { key in
            let capture = APIResponseCapture()
            let output = try await APIClient.capturing(capture) {
                try await APIClient.withHeaders(idempotencyKey: key) {
                    try await api.client.checklistrun_create(
                        .init(
                            path: .init(workspace_id: id),
                            headers: .init(Idempotency_hyphen_Key: key),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
            return try base.decode(ChecklistRun.self, from: capture).id
        }
    }

    func answer(runID: String, version: Int, answers: [ChecklistAnswerValue]) async throws -> ChecklistRun {
        let id = try await base.workspaceID()
        let body = Components.Schemas.ChecklistAnswers(
            answers: answers.map {
                Components.Schemas.ChecklistAnswer(
                    attachment_id: $0.attachmentID,
                    checked: $0.checked,
                    number: $0.number,
                    step_id: $0.stepID,
                    text: $0.text
                )
            }
        )
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await APIClient.withHeaders(ifMatch: "\"\(version)\"") {
                try await api.client.checklistrun_answer(
                    .init(path: .init(workspace_id: id, id: runID), body: .json(body))
                )
            }
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        return try base.decode(ChecklistRun.self, from: capture)
    }

    func finish(runID: String, version: Int, complete: Bool) async throws -> ChecklistRun {
        let id = try await base.workspaceID()
        let body = Components.Schemas.ChecklistRunAction(action: complete ? "complete" : "abandon")
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await APIClient.withHeaders(ifMatch: "\"\(version)\"") {
                try await api.client.checklistrun_status(
                    .init(path: .init(workspace_id: id, id: runID), body: .json(body))
                )
            }
        }
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
        // A kept start key would give back this closed checklist.
        retryKeys.forget(operation: "checklistrun_create")
        return try base.decode(ChecklistRun.self, from: capture)
    }

    func cancelTask(id taskID: String, version: Int) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.ChecklistTaskAction(action: "cancel")
        try await APIClient.withHeaders(ifMatch: "\"\(version)\"") {
            let output = try await api.client.checklisttask_status(
                .init(path: .init(workspace_id: id, id: taskID), body: .json(body))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func raiseEvent(type: String, subject: String) async throws {
        let id = try await base.workspaceID()
        let body = Components.Schemas.ChecklistEvent(event_type: type, subject: subject.nonEmpty)
        let signature = try RetryKeys.Signature(operation: "checklistevent_create", workspaceID: id, body: body)
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.checklistevent_create(
                    .init(
                        path: .init(workspace_id: id),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }
}
