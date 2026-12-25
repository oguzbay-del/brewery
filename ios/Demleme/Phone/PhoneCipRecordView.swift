import Foundation
import Observation
import SwiftUI

/// The vessel or container that a CIP run cleaned.
struct PhoneCipTarget: Equatable, Sendable {
    let kind: String
    let id: String
    let label: String

    /// `nil` for a lot: it has no CIP.
    init?(_ card: ScanCard) {
        guard card.kind == .vessel || card.kind == .container else { return nil }
        kind = card.kind.rawValue
        id = card.id.uuidString.lowercased()
        label = card.label
    }
}

/// The values that the user typed for one CIP run. The app does not convert or calculate them.
struct PhoneCipDraft: Equatable, Sendable {
    var program = ""
    var result = "pass"
    var startedAt = Date()
    var endedAt = Date()
    var chemical = ""
    var concentration = ""
    var temperature = ""
    var note = ""
    /// The steps that the operator did with the app. When there are steps, the run starts with the
    /// first one and ends with the last one.
    var steps: [CipStepDraft] = []

    var runningStep: CipStepDraft? { steps.first { $0.endedAt == nil } }

    mutating func startStep(_ kind: String, at now: Date = Date()) {
        guard runningStep == nil, steps.count < CipStep.limit else { return }
        // A change of the device clock must not put a step before the end of the last one.
        let start = max(now, steps.last?.endedAt ?? now)
        steps.append(CipStepDraft(id: UUID(), kind: kind, startedAt: start))
    }

    mutating func finishStep(at now: Date = Date()) {
        guard let index = steps.firstIndex(where: { $0.endedAt == nil }) else { return }
        steps[index].endedAt = max(now, steps[index].startedAt)
    }

    /// `nil` until the program is typed, each number field is a number or empty, and each step
    /// is finished.
    @MainActor
    func request(target: PhoneCipTarget) -> CipLogCreateRequest? {
        let program = program.trimmingCharacters(in: .whitespacesAndNewlines)
        let unreadable = IPadE22CipLogCreateSheet.unreadableLabel(
            concentration: concentration, temperature: temperature
        )
        let done = steps.compactMap(\.step)
        guard !program.isEmpty, unreadable == nil, done.count == steps.count else { return nil }
        return CipLogCreateRequest(
            targetKind: target.kind,
            targetIDs: [target.id],
            program: program,
            startedAt: done.first?.startedAt ?? startedAt,
            endedAt: done.last?.endedAt ?? endedAt,
            result: result,
            chemical: chemical.isEmpty ? nil : chemical,
            concentration: DailyInput.amount(concentration),
            temperature: DailyInput.number(temperature),
            note: note.isEmpty ? nil : note,
            steps: done
        )
    }
}

/// Records a CIP run with `cip_log_create`. After a lost answer the same input sends the same key.
@MainActor
@Observable
final class PhoneCipRecordStore {
    var draft = PhoneCipDraft()
    private(set) var target: PhoneCipTarget?
    private(set) var isSaving = false
    private(set) var failureKey: String?

    @ObservationIgnored private let service: (RetryKeys) -> any IPadE22CipPackagingService
    @ObservationIgnored private let scan: any ScanService
    @ObservationIgnored private let register: UnansweredWrites

    /// - Parameter service: makes the service with the key store of one record.
    init(
        service: @escaping (RetryKeys) -> any IPadE22CipPackagingService,
        scan: any ScanService,
        target: PhoneCipTarget?,
        register: UnansweredWrites
    ) {
        self.service = service
        self.scan = scan
        self.target = target
        self.register = register
        restore()
    }

    /// True when this input got no clear answer: the screen asks before it sends.
    var isUnanswered: Bool {
        guard let target else { return false }
        return register.cip[target.id]?.draft == draft
    }

    /// Fills the form with the record of this target that got no answer, with its times.
    private func restore() {
        guard let target, let kept = register.cip[target.id] else { return }
        draft = kept.draft
    }

    var canSave: Bool {
        guard !isSaving, let target else { return false }
        return draft.request(target: target) != nil
    }

    /// Finds the vessel or container of a code (`scan_resolve`). It writes nothing.
    func resolve(_ code: String) async {
        failureKey = nil
        do {
            let card = try await scan.resolve(code: code)
            target = PhoneCipTarget(card)
            restore()
            if target == nil { failureKey = "cip.wrong_target" }
        } catch {
            let status = APIError.unwrap(error)?.status
            failureKey = status == 404 ? "scan.error_not_found" : ShortWriteFailure.textKey(error)
        }
    }

    /// Returns `true` when the server has the record. `.newMovement` writes a separate record.
    func save(repeating: StockRepeat? = nil) async -> Bool {
        guard !isSaving, let target, let request = draft.request(target: target) else { return false }
        isSaving = true
        defer { isSaving = false }
        failureKey = nil
        if repeating == .newMovement { register.cip[target.id] = nil }
        let sent = draft
        let keys = register.cip[target.id]?.keys ?? RetryKeys()
        do {
            _ = try await service(keys).createCipLog(request)
        } catch where APIError.isAlreadySaved(error) {
            // Saved on the server.
        } catch {
            if !APIError.isFinalRefusal(error) {
                register.cip[target.id] = UnansweredWrites.Cip(draft: sent, keys: keys)
            } else if register.cip[target.id]?.draft == sent {
                register.cip[target.id] = nil
            }
            failureKey = ShortWriteFailure.textKey(error)
            return false
        }
        if register.cip[target.id]?.draft == sent { register.cip[target.id] = nil }
        return true
    }
}

/// The CIP record form of the iPhone. The record is written only after a confirmation.
struct PhoneCipRecordView: View {
    @State private var store: PhoneCipRecordStore
    private let onSaved: @MainActor () async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var scans = false
    @State private var confirms = false

    init(live: AppLive, target: PhoneCipTarget?, onSaved: @escaping @MainActor () async -> Void) {
        let api = live.api
        let workspace = live.workspace
        let record = PhoneCipRecordStore(
            service: { LiveIPadE22CipPackagingService(api: api, workspace: workspace, retryKeys: $0) },
            scan: LiveScanService(api: api, workspace: workspace),
            target: target,
            register: .shared
        )
        _store = State(initialValue: record)
        self.onSaved = onSaved
    }

    var body: some View {
        NavigationStack {
            Form {
                if let key = store.failureKey {
                    Callout(tone: .error, title: UiText.text(key))
                }
                targetSection
                runSection
                PhoneCipStepSection(draft: $store.draft)
                detailSection
            }
            .navigationTitle(IPadE22CipPackagingText.text("create_cip_title"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("scan.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text("daily.save")) { confirms = true }
                        .disabled(!store.canSave)
                        .accessibilityIdentifier("cip.save")
                }
            }
            .confirmationDialog(
                UiText.text(store.isUnanswered ? "cip.repeat_title" : "cip.confirm"),
                isPresented: $confirms,
                titleVisibility: .visible
            ) {
                confirmButtons
            }
        }
        // A swipe must not drop the steps that the operator did.
        .interactiveDismissDisabled(!store.draft.steps.isEmpty)
        .sheet(isPresented: $scans) {
            BarcodeCaptureView { code in
                Task { await store.resolve(code) }
            }
        }
    }

    @ViewBuilder
    private var confirmButtons: some View {
        if store.isUnanswered {
            Button(UiText.text("cip.repeat_retry")) {
                Task { await save(.retry) }
            }
            Button(UiText.text("cip.repeat_new")) {
                Task { await save(.newMovement) }
            }
        } else {
            Button(UiText.text("daily.save")) {
                Task { await save(nil) }
            }
        }
    }

    private var targetSection: some View {
        Section(UiText.text("cip.target")) {
            if let target = store.target {
                Text(target.label)
                    .accessibilityIdentifier("cip.target")
            }
            Button(UiText.text("cip.scan_target")) { scans = true }
                .accessibilityIdentifier("cip.scan_target")
        }
    }

    private var runSection: some View {
        Section {
            TextField(IPadE22CipPackagingText.text("program_label"), text: $store.draft.program)
                .autocorrectionDisabled()
            if store.draft.steps.isEmpty {
                DatePicker(IPadE22CipPackagingText.text("started_at_label"), selection: $store.draft.startedAt)
                DatePicker(IPadE22CipPackagingText.text("ended_at_label"), selection: $store.draft.endedAt)
            }
            Picker(IPadE22CipPackagingText.text("result_label"), selection: $store.draft.result) {
                Text(IPadE22CipPackagingText.text("result_pass")).tag("pass")
                Text(IPadE22CipPackagingText.text("result_fail")).tag("fail")
            }
        }
    }

    private var detailSection: some View {
        Section {
            TextField(IPadE22CipPackagingText.text("chemical_label"), text: $store.draft.chemical)
                .autocorrectionDisabled()
            TextField(IPadE22CipPackagingText.text("concentration_label"), text: $store.draft.concentration)
                .keyboardType(.decimalPad)
            TextField(IPadE22CipPackagingText.text("temperature_label"), text: $store.draft.temperature)
                .keyboardType(.decimalPad)
            TextField(IPadE22CipPackagingText.text("note_label"), text: $store.draft.note)
        }
    }

    private func save(_ repeating: StockRepeat?) async {
        guard await store.save(repeating: repeating) else { return }
        await onSaved()
        dismiss()
    }
}

/// The steps of a CIP: start one, see its time, type its values and finish it.
private struct PhoneCipStepSection: View {
    @Binding var draft: PhoneCipDraft

    var body: some View {
        Section(UiText.text("cip.step")) {
            ForEach($draft.steps) { $step in
                if step.endedAt == nil {
                    running($step)
                } else {
                    Text(step.step?.summary ?? CipStep.name(step.kind))
                }
            }
            .onDelete { draft.steps.remove(atOffsets: $0) }
            if draft.runningStep == nil, draft.steps.count < CipStep.limit {
                Menu {
                    ForEach(CipStep.kinds, id: \.self) { kind in
                        Button(CipStep.name(kind)) { draft.startStep(kind) }
                    }
                } label: {
                    Label(UiText.text("cip.step"), systemImage: "play.fill")
                }
                .accessibilityIdentifier("cip.step.start")
            }
        }
    }

    @ViewBuilder
    private func running(_ step: Binding<CipStepDraft>) -> some View {
        LabeledContent(CipStep.name(step.wrappedValue.kind)) {
            Text(step.wrappedValue.startedAt, style: .timer)
                .monospacedDigit()
        }
        TextField(IPadE22CipPackagingText.text("concentration_label"), text: step.concentration)
            .keyboardType(.decimalPad)
        TextField(IPadE22CipPackagingText.text("temperature_label"), text: step.temperature)
            .keyboardType(.decimalPad)
        Button(UiText.text("cip.finish_step")) { draft.finishStep() }
            .disabled(isUnreadable(step.wrappedValue))
            .accessibilityIdentifier("cip.step.finish")
    }

    /// A finished step has no fields, so its numbers must be readable before.
    private func isUnreadable(_ step: CipStepDraft) -> Bool {
        DailyInput.isUnreadableAmount(step.concentration) || DailyInput.isUnreadable(step.temperature)
    }
}

/// E22 on the iPhone: the CIP list, and a new record with `container.status`.
struct PhoneCipScreen: View {
    let live: AppLive

    @State private var canRecord = false
    @State private var records = false
    /// Changes after a save, so that the list is read again.
    @State private var version = 0

    init(live: AppLive) {
        self.live = live
    }

    var body: some View {
        PhoneLiveCompactDestination(
            screen: .e22,
            loader: LivePhoneE22Loader(api: live.api, workspace: live.workspace)
        )
        .id(version)
        .toolbar {
            if canRecord {
                ToolbarItem(placement: .primaryAction) {
                    Button(UiText.text("scan.short_cip")) { records = true }
                        .accessibilityIdentifier("cip.new")
                }
            }
        }
        .sheet(isPresented: $records) {
            PhoneCipRecordView(live: live, target: nil) { version += 1 }
        }
        .task { canRecord = (try? await live.workspace.context())?.permissions.contains("container.status") ?? false }
    }
}
