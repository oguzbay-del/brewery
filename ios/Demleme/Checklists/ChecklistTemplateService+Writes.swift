import Foundation

extension LiveChecklistTemplateService {
    private var workspaces: LivePurchasingService {
        LivePurchasingService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    func createTemplate(_ draft: ChecklistTemplateDraft) async throws {
        let id = try await workspaces.workspaceID()
        let steps = draft.steps.map { step in
            Components.Schemas.ChecklistStep(
                kind: step.kind,
                max_value: step.maximum,
                min_value: step.minimum,
                options: step.optionList,
                prompt: step.prompt.cleaned,
                required: step.required
            )
        }
        let body = Components.Schemas.NewChecklistTemplate(
            active: draft.active,
            code: draft.code.cleaned,
            description: draft.description.nonEmpty,
            name: draft.name.cleaned,
            steps: steps
        )
        let signature = try RetryKeys.Signature(operation: "checklisttemplate_create", workspaceID: id, body: body)
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.checklisttemplate_create(
                    .init(
                        path: .init(workspace_id: id),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    /// The instruction of the template stays: the patch does not name it.
    static func templatePatch(_ draft: ChecklistTemplateDraft) -> [String: Any] {
        let steps: [[String: Any]] = draft.steps.map { step in
            var value: [String: Any] = [
                "kind": step.kind,
                "prompt": step.prompt.cleaned,
                "required": step.required,
                "options": step.optionList,
            ]
            if let minimum = step.minimum { value["min_value"] = minimum }
            if let maximum = step.maximum { value["max_value"] = maximum }
            return value
        }
        return [
            "code": draft.code.cleaned,
            "name": draft.name.cleaned,
            "description": draft.description.nonEmpty.map { $0 as Any } ?? NSNull(),
            "active": draft.active,
            "steps": steps,
        ]
    }

    func updateTemplate(id templateID: String, version: Int, draft: ChecklistTemplateDraft) async throws {
        let id = try await workspaces.workspaceID()
        let data = try JSONSerialization.data(withJSONObject: Self.templatePatch(draft))
        let api = api
        try await APIClient.withBody(data, ifMatch: "\"\(version)\"") {
            let output = try await api.client.checklisttemplate_update(
                .init(
                    path: .init(workspace_id: id, id: templateID),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func createTrigger(templateID: String, draft: ChecklistTriggerDraft) async throws {
        let id = try await workspaces.workspaceID()
        let scheduled = draft.kind == "schedule"
        let unit = scheduled ? draft.unit.nonEmpty : nil
        let body = Components.Schemas.NewChecklistTrigger(
            active: draft.active,
            event_type: scheduled ? nil : draft.eventType,
            name: draft.name.cleaned,
            recurrence_interval: unit == nil ? nil : Int32(draft.interval.cleaned),
            recurrence_unit: unit,
            starts_at: scheduled ? draft.startsAt : nil,
            template_id: templateID,
            trigger_kind: draft.kind
        )
        let signature = try RetryKeys.Signature(operation: "checklisttrigger_create", workspaceID: id, body: body)
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.checklisttrigger_create(
                    .init(
                        path: .init(workspace_id: id),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    /// The kind and the template of a trigger do not change. An unchanged start time is not sent:
    /// a new one makes the server replace the open task.
    static func triggerPatch(_ trigger: ChecklistTrigger, draft: ChecklistTriggerDraft) -> [String: Any] {
        var patch: [String: Any] = ["name": draft.name.cleaned, "active": draft.active]
        if trigger.triggerKind == "event" {
            patch["event_type"] = draft.eventType
            return patch
        }
        if draft.startsAt != ChecklistTriggerDraft(trigger).startsAt {
            patch["starts_at"] = ChecklistDate.string(draft.startsAt)
        }
        let unit = draft.unit.nonEmpty
        patch["recurrence_unit"] = unit.map { $0 as Any } ?? NSNull()
        let interval = unit == nil ? nil : Int(draft.interval.cleaned)
        patch["recurrence_interval"] = interval.map { $0 as Any } ?? NSNull()
        return patch
    }

    func updateTrigger(_ trigger: ChecklistTrigger, draft: ChecklistTriggerDraft) async throws {
        let id = try await workspaces.workspaceID()
        let data = try JSONSerialization.data(withJSONObject: Self.triggerPatch(trigger, draft: draft))
        let api = api
        try await APIClient.withBody(data, ifMatch: "\"\(trigger.version)\"") {
            let output = try await api.client.checklisttrigger_update(
                .init(
                    path: .init(workspace_id: id, id: trigger.id),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}
