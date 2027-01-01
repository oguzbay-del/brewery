import Foundation
import Observation

/// Text of the checklist screens, from the catalog group `checklists`.
enum ChecklistText {
    static func text(_ key: String) -> String {
        UiText.text("checklists.\(key)")
    }

    static func code(_ prefix: String, _ value: String) -> String {
        UiText.text("checklists.\(prefix)_\(value)", fallback: value)
    }
}

@MainActor
@Observable
final class ChecklistTemplateListStore {
    private(set) var phase: PurchasingPhase<[ChecklistTemplate]> = .loading
    private(set) var canEdit = false
    var search = ""

    let service: any ChecklistTemplateService
    private let permissions: @Sendable () async -> Set<String>

    init(service: any ChecklistTemplateService, permissions: @escaping @Sendable () async -> Set<String>) {
        self.service = service
        self.permissions = permissions
    }

    func load() async {
        canEdit = await permissions().contains("checklists.manage")
        do {
            let list = try await service.templates(search: search, active: nil)
            try Task.checkCancellation()
            phase = .loaded(list)
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }
}

/// The editor of one template. A `412` reads the template and its values again.
@MainActor
@Observable
final class ChecklistTemplateEditorStore {
    private(set) var phase: PurchasingPhase<Bool> = .loading
    private(set) var triggers: [ChecklistTrigger] = []
    private(set) var triggerFailure: PurchasingFailure?
    private(set) var isSaving = false
    private(set) var failure: PurchasingFailure?
    var draft = ChecklistTemplateDraft()

    let service: any ChecklistTemplateService
    /// `nil` for a new template.
    let templateID: String?
    private var version = 0

    init(service: any ChecklistTemplateService, templateID: String?) {
        self.service = service
        self.templateID = templateID
    }

    var canSave: Bool { !isSaving && draft.isComplete }

    func load() async {
        guard let templateID else {
            phase = .loaded(true)
            return
        }
        do {
            let template = try await service.template(id: templateID)
            apply(template)
            await loadTriggers()
            phase = .loaded(true)
        } catch {
            phase = .failed(PurchasingFailure(error))
        }
    }

    func loadTriggers() async {
        guard let templateID else { return }
        do {
            triggers = try await service.triggers(templateID: templateID)
            triggerFailure = nil
        } catch {
            triggerFailure = PurchasingFailure(error)
        }
    }

    /// True when the server took the template.
    func save() async -> Bool {
        guard canSave else { return false }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        do {
            if let templateID {
                try await service.updateTemplate(id: templateID, version: version, draft: draft)
            } else {
                try await service.createTemplate(draft)
            }
            return true
        } catch {
            failure = PurchasingFailure(error)
            if APIError.unwrap(error)?.status == 412, let templateID,
               let fresh = try? await service.template(id: templateID) {
                apply(fresh)
            }
            return false
        }
    }

    func move(_ id: UUID, by offset: Int) {
        guard let index = draft.steps.firstIndex(where: { $0.id == id }) else { return }
        let target = index + offset
        guard draft.steps.indices.contains(target) else { return }
        draft.steps.swapAt(index, target)
    }

    func remove(_ id: UUID) {
        draft.steps.removeAll { $0.id == id }
    }

    private func apply(_ template: ChecklistTemplate) {
        version = template.version
        draft = ChecklistTemplateDraft(template)
    }
}

/// The form of one trigger. A `412` reads the trigger again.
@MainActor
@Observable
final class ChecklistTriggerStore {
    private(set) var trigger: ChecklistTrigger?
    private(set) var isSaving = false
    private(set) var failure: PurchasingFailure?
    var draft: ChecklistTriggerDraft

    let service: any ChecklistTemplateService
    let templateID: String

    init(service: any ChecklistTemplateService, templateID: String, trigger: ChecklistTrigger?) {
        self.service = service
        self.templateID = templateID
        self.trigger = trigger
        draft = trigger.map { ChecklistTriggerDraft($0) } ?? ChecklistTriggerDraft()
    }

    var canSave: Bool { !isSaving && draft.isComplete }

    func save() async -> Bool {
        guard canSave else { return false }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        do {
            if let trigger {
                try await service.updateTrigger(trigger, draft: draft)
            } else {
                try await service.createTrigger(templateID: templateID, draft: draft)
            }
            return true
        } catch {
            failure = PurchasingFailure(error)
            if APIError.unwrap(error)?.status == 412, let trigger,
               let fresh = try? await service.trigger(id: trigger.id) {
                self.trigger = fresh
                draft = ChecklistTriggerDraft(fresh)
            }
            return false
        }
    }
}
