import Foundation
import Observation

/// The open tasks and the started checklists.
@MainActor
@Observable
final class ChecklistFillStore {
    private(set) var phase: PurchasingPhase<ChecklistWork> = .loading
    private(set) var canFill = false
    private(set) var canManage = false
    private(set) var isSaving = false
    private(set) var failure: PurchasingFailure?

    let service: any ChecklistFillService
    private let permissions: @Sendable () async -> Set<String>

    init(service: any ChecklistFillService, permissions: @escaping @Sendable () async -> Set<String>) {
        self.service = service
        self.permissions = permissions
    }

    func load() async {
        let granted = await permissions()
        canFill = ChecklistPermission.canFill(granted)
        canManage = granted.contains("checklists.manage")
        do {
            phase = .loaded(try await service.work())
        } catch {
            if !Task.isCancelled { phase = .failed(PurchasingFailure(error)) }
        }
    }

    /// The id of the checklist of a task. Starts one when the task has none.
    func open(_ task: ChecklistTask) async -> String? {
        if let runID = task.runId { return runID }
        guard canFill, !isSaving else { return nil }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        do {
            return try await service.start(taskID: task.id, templateID: nil, subject: "")
        } catch {
            failure = PurchasingFailure(error)
            await load()
            return nil
        }
    }

    func cancel(_ task: ChecklistTask) async {
        guard canManage, !isSaving else { return }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        do {
            try await service.cancelTask(id: task.id, version: task.version)
        } catch {
            failure = PurchasingFailure(error)
        }
        // Also after a `412`: the list shows the new state.
        await load()
    }
}

/// Why the picked photo of one step was not taken.
struct ChecklistPhotoNote: Equatable, Sendable {
    let stepID: String
    let message: String
}

/// One checklist. Typed values stay until the server takes them, also after a `412`.
@MainActor
@Observable
final class ChecklistRunStore {
    private(set) var phase: PurchasingPhase<ChecklistRun> = .loading
    private(set) var isSaving = false
    private(set) var failure: PurchasingFailure?
    private(set) var photoNote: ChecklistPhotoNote?
    private var edits: [String: ChecklistAnswerDraft] = [:]

    let service: any ChecklistFillService
    let runID: String

    init(service: any ChecklistFillService, runID: String) {
        self.service = service
        self.runID = runID
    }

    private var run: ChecklistRun? {
        if case let .loaded(run) = phase { run } else { nil }
    }

    func draft(_ step: ChecklistRunStep) -> ChecklistAnswerDraft {
        edits[step.id] ?? ChecklistAnswerDraft(step)
    }

    func set(_ draft: ChecklistAnswerDraft, for step: ChecklistRunStep) {
        edits[step.id] = draft
    }

    private var changed: [ChecklistRunStep] {
        (run?.steps ?? []).filter { step in
            edits[step.id].map { $0 != ChecklistAnswerDraft(step) } ?? false
        }
    }

    var hasChanges: Bool { !changed.isEmpty }

    /// False while a number field holds text that is not a number.
    var isReadable: Bool {
        !changed.contains { $0.kind == "number" && DailyInput.isUnreadableAmount(draft($0).text) }
    }

    func load() async {
        do {
            phase = .loaded(try await service.run(id: runID))
        } catch {
            phase = .failed(PurchasingFailure(error))
        }
    }

    func save() async {
        await write { _ = try await self.sendAnswers() }
    }

    func complete() async {
        await write {
            let current = try await self.sendAnswers()
            self.phase = .loaded(
                try await self.service.finish(runID: current.id, version: current.version, complete: true)
            )
        }
    }

    func abandon() async {
        await write {
            guard let current = self.run else { return }
            self.phase = .loaded(
                try await self.service.finish(runID: current.id, version: current.version, complete: false)
            )
            self.edits = [:]
        }
    }

    /// `jpeg` is `nil` when the picked photo could not be read.
    func addPhoto(_ jpeg: Data?, to step: ChecklistRunStep) async {
        photoNote = nil
        guard let jpeg else {
            note("photo_unreadable", step)
            return
        }
        // The photo saves all typed values, so each number must be readable.
        guard isReadable else {
            note("photo_fix_number", step)
            return
        }
        guard !isSaving else {
            note("photo_busy", step)
            return
        }
        await write {
            var value = self.draft(step)
            value.attachmentID = try await self.service.addPhoto(jpeg, runID: self.runID)
            self.edits[step.id] = value
            _ = try await self.sendAnswers()
        }
        if failure != nil { note("photo_failed", step) }
    }

    private func note(_ key: String, _ step: ChecklistRunStep) {
        photoNote = ChecklistPhotoNote(stepID: step.id, message: ChecklistText.text(key))
    }

    private func sendAnswers() async throws -> ChecklistRun {
        guard let current = run else { throw PurchasingServiceError.unreadableResponse }
        let answers = changed.map { ChecklistAnswerValue(step: $0, draft: draft($0)) }
        guard !answers.isEmpty else { return current }
        let saved = try await service.answer(runID: current.id, version: current.version, answers: answers)
        phase = .loaded(saved)
        edits = [:]
        return saved
    }

    private func write(_ body: @MainActor () async throws -> Void) async {
        guard !isSaving, isReadable else { return }
        isSaving = true
        failure = nil
        defer { isSaving = false }
        do {
            try await body()
        } catch {
            failure = PurchasingFailure(error)
            if APIError.unwrap(error)?.status == 412 { await load() }
        }
    }
}
