import Foundation
import Observation

/// The values of one step row, as the user copies them from the paper sheet.
struct PaperStepEdit: Equatable, Sendable {
    var hasStart: Bool
    var start: Date
    var hasEnd: Bool
    var end: Date
    var status: BrewDayStepStatus

    init(step: BrewDayStep, now: Date) {
        hasStart = step.actualStartAt != nil
        start = step.actualStartAt ?? step.plannedStartAt ?? now
        hasEnd = step.actualEndAt != nil
        end = step.actualEndAt ?? step.plannedEndAt ?? start
        status = step.stepStatus ?? .pending
    }

    var isRangeValid: Bool { !(hasStart && hasEnd) || end >= start }
}

enum PaperNotice: Equatable, Sendable {
    case invalidRange
    case stale
    case readOnly
    case reasonRequired
    case failed

    var message: String {
        switch self {
        case .invalidRange: UiText.text("paper_transfer.invalid_range")
        case .reasonRequired: UiText.text("paper_transfer.reason_required")
        case .stale: UiText.text("paper_transfer.stale")
        case .readOnly: UiText.text("paper_transfer.read_only")
        case .failed: UiText.text("paper_transfer.action_error")
        }
    }

    static func of(_ error: any Error) -> PaperNotice {
        switch APIError.unwrap(error)?.status {
        case 403: .readOnly
        case 412: .stale
        // The range is checked before the send, so the server only rejects a missing reason.
        case 422: .reasonRequired
        default: .failed
        }
    }
}

protocol PaperTransferService: Sendable {
    func steps(batchID: String) async throws -> [BrewDayStep]
    /// Writes the paper values of one step (`input_source` = `paper`) with `If-Match`.
    /// A completed batch needs a `reason`.
    func save(batchID: String, step: BrewDayStep, edit: PaperStepEdit, reason: String?) async throws -> BrewDayStep
    /// Closes one step now, without the timer.
    func complete(batchID: String, step: BrewDayStep, at: Date, reason: String?) async throws -> BrewDayStep
}

/// `batchstep_list` and `batchstep_update`.
struct LivePaperTransferService: PaperTransferService {
    let api: APIClient
    let workspace: WorkspaceResolver

    private var brewDay: LiveBrewDayService { LiveBrewDayService(api: api, workspace: workspace) }

    func steps(batchID: String) async throws -> [BrewDayStep] {
        try await brewDay.steps(batchID: batchID)
    }

    func complete(batchID: String, step: BrewDayStep, at: Date, reason: String?) async throws -> BrewDayStep {
        let change = BrewDayStepChange(stepID: step.id, status: .done, at: at, reason: reason)
        return try await brewDay.updateStep(batchID: batchID, change: change, version: step.version)
    }

    func save(batchID: String, step: BrewDayStep, edit: PaperStepEdit, reason: String?) async throws -> BrewDayStep {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let patch = Components.Schemas.StepPatch(
            actual_end_at: edit.hasEnd ? edit.end : nil,
            actual_start_at: edit.hasStart ? edit.start : nil,
            input_source: "paper",
            reason: reason,
            status: edit.status.rawValue
        )
        let ifMatch = "\"\(step.version)\""
        let data = try await PhoneLiveRead.capture {
            let output = try await APIClient.withHeaders(ifMatch: ifMatch) {
                try await api.client.batchstep_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: batchID, step_id: step.id),
                        body: .application_merge_hyphen_patch_plus_json(patch)
                    )
                )
            }
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try BrewDayDecoding.step(data: data)
    }
}

@MainActor
@Observable
final class PaperTransferStore {
    let batchID: String
    private(set) var load: DailyLoad<[BrewDayStep]> = .loading
    private(set) var isSaving = false
    private(set) var notice: PaperNotice?
    var edits: [String: PaperStepEdit] = [:]
    /// The server asked for the reason of a correction (completed batch).
    private(set) var needsReason = false
    var reason = ""
    private var sentReason: String? {
        let text = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        return text.isEmpty ? nil : text
    }

    @ObservationIgnored private let service: any PaperTransferService
    @ObservationIgnored private let now: @Sendable () -> Date
    /// The rows as they were filled from the server. A row that differs has unsaved input.
    @ObservationIgnored private var filled: [String: PaperStepEdit] = [:]

    init(service: any PaperTransferService, batchID: String, now: @escaping @Sendable () -> Date = { Date() }) {
        self.service = service
        self.batchID = batchID
        self.now = now
    }

    func reload() async {
        load = .loading
        await fetch()
    }

    func save(_ step: BrewDayStep) async {
        guard let edit = edits[step.id] else { return }
        guard edit.isRangeValid else {
            notice = .invalidRange
            return
        }
        await write(step.id) { try await service.save(batchID: batchID, step: step, edit: edit, reason: sentReason) }
    }

    func complete(_ step: BrewDayStep) async {
        guard step.isOpen else { return }
        let time = now()
        await write(step.id) { try await service.complete(batchID: batchID, step: step, at: time, reason: sentReason) }
    }

    /// Reads the steps and fills the edit rows; the `kept` rows stay as the user typed them.
    /// A failed read after a write keeps the old rows.
    private func fetch(keeping kept: [String: PaperStepEdit] = [:]) async {
        do {
            let steps = try await service.steps(batchID: batchID)
            let time = now()
            filled = Dictionary(uniqueKeysWithValues: steps.map { ($0.id, PaperStepEdit(step: $0, now: time)) })
            edits = filled.merging(kept.filter { filled[$0.key] != nil }) { _, typed in typed }
            load = .ready(steps)
        } catch is CancellationError {
            return
        } catch {
            if case .ready = load { return }
            load = .failure(error)
        }
    }

    private func write(_ stepID: String, _ operation: @MainActor () async throws -> BrewDayStep) async {
        guard !isSaving, case let .ready(steps) = load else { return }
        isSaving = true
        defer { isSaving = false }
        notice = nil
        do {
            let saved = try await operation()
            let row = PaperStepEdit(step: saved, now: now())
            filled[saved.id] = row
            edits[saved.id] = row
            load = .ready(steps.map { $0.id == saved.id ? saved : $0 })
        } catch {
            notice = .of(error)
            if notice == .reasonRequired { needsReason = true }
            guard notice == .stale else { return }
            // Only the stale step takes the server values; unsaved input of other steps stays.
            await fetch(keeping: edits.filter { $0.key != stepID && $0.value != filled[$0.key] })
        }
    }
}
