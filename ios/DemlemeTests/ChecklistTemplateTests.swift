import Foundation
import Testing

@testable import Demleme

private func makeTemplate(version: Int = 1, name: String = "Fill") -> ChecklistTemplate {
    ChecklistTemplate(
        id: "t1", code: "C-1", name: name, description: nil, instructionId: nil, active: true,
        version: version,
        steps: [
            ChecklistStepRecord(
                kind: "choice", prompt: "Size", required: true, minValue: nil, maxValue: nil, options: ["a", "b"]
            ),
        ]
    )
}

private final class FakeTemplateService: ChecklistTemplateService, @unchecked Sendable {
    var current = makeTemplate()
    var updateError: APIError?
    var versions: [Int] = []
    var triggerError: APIError?

    func templates(search _: String, active _: Bool?) async throws -> [ChecklistTemplate] { [current] }
    func template(id _: String) async throws -> ChecklistTemplate { current }
    func createTemplate(_: ChecklistTemplateDraft) async throws {}

    func updateTemplate(id _: String, version: Int, draft _: ChecklistTemplateDraft) async throws {
        versions.append(version)
        if let updateError { throw updateError }
    }

    func triggers(templateID _: String) async throws -> [ChecklistTrigger] {
        if let triggerError { throw triggerError }
        return []
    }

    func trigger(id _: String) async throws -> ChecklistTrigger {
        throw PurchasingServiceError.unreadableResponse
    }

    func createTrigger(templateID _: String, draft _: ChecklistTriggerDraft) async throws {}
    func updateTrigger(_: ChecklistTrigger, draft _: ChecklistTriggerDraft) async throws {}
}

@MainActor
struct ChecklistTemplateTests {
    @Test("A choice step needs options and a number step needs readable limits")
    func stepNeedsValues() {
        var step = ChecklistStepDraft()
        step.prompt = "Check"
        step.kind = "choice"
        #expect(!step.isComplete)
        step.options = "yes\n\nno"
        #expect(step.optionList == ["yes", "no"])
        step.kind = "number"
        step.minValue = "x"
        #expect(!step.isComplete)
    }

    @Test("Only the manage right gives the edit controls", arguments: [true, false])
    func permissionControlsEdits(manages: Bool) async {
        let granted: Set<String> = manages ? ["checklists.view", "checklists.manage"] : ["checklists.view"]
        let store = ChecklistTemplateListStore(service: FakeTemplateService()) { granted }
        await store.load()
        #expect(store.canEdit == manages)
    }

    @Test("A 412 reads the template again")
    func staleSaveReadsAgain() async {
        let service = FakeTemplateService()
        let store = ChecklistTemplateEditorStore(service: service, templateID: "t1")
        await store.load()
        store.draft.name = "Mine"
        service.current = makeTemplate(version: 2, name: "Theirs")
        service.updateError = .unexpected(status: 412)
        #expect(await store.save() == false)
        #expect(store.draft.name == "Theirs")
        service.updateError = nil
        #expect(await store.save())
        #expect(service.versions == [1, 2])
    }

    @Test("A trigger read error is not an empty list, and a retry clears it")
    func triggerReadError() async {
        let service = FakeTemplateService()
        service.triggerError = .unexpected(status: 500)
        let store = ChecklistTemplateEditorStore(service: service, templateID: "t1")
        await store.load()
        #expect(store.triggerFailure != nil)
        service.triggerError = nil
        await store.loadTriggers()
        #expect(store.triggerFailure == nil)
    }

    @Test("An unchanged start time is not in the trigger patch")
    func triggerPatchKeepsStart() {
        let trigger = ChecklistTrigger(
            id: "g1", templateId: "t1", name: "Daily", triggerKind: "schedule", eventType: nil,
            startsAt: "2027-01-05T08:00:00Z", recurrenceUnit: "day", recurrenceInterval: 1, active: true, version: 1
        )
        let draft = ChecklistTriggerDraft(trigger)
        let patch = LiveChecklistTemplateService.triggerPatch(trigger, draft: draft)
        #expect(patch["starts_at"] == nil)
        #expect(patch["recurrence_unit"] as? String == "day")
    }
}
