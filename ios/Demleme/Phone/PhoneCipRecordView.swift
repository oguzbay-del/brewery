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

    /// `nil` until the program is typed and each number field is a number or empty.
    @MainActor
    func request(target: PhoneCipTarget) -> CipLogCreateRequest? {
        let program = program.trimmingCharacters(in: .whitespacesAndNewlines)
        let unreadable = IPadE22CipLogCreateSheet.unreadableLabel(
            concentration: concentration, temperature: temperature
        )
        guard !program.isEmpty, unreadable == nil else { return nil }
        return CipLogCreateRequest(
            targetKind: target.kind,
            targetIDs: [target.id],
            program: program,
            startedAt: startedAt,
            endedAt: endedAt,
            result: result,
            chemical: chemical.isEmpty ? nil : chemical,
            concentration: DailyInput.amount(concentration),
            temperature: DailyInput.number(temperature),
            note: note.isEmpty ? nil : note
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

    @ObservationIgnored private let service: any IPadE22CipPackagingService
    @ObservationIgnored private let scan: any ScanService

    init(service: any IPadE22CipPackagingService, scan: any ScanService, target: PhoneCipTarget?) {
        self.service = service
        self.scan = scan
        self.target = target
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
            if target == nil { failureKey = "cip.wrong_target" }
        } catch {
            let status = APIError.unwrap(error)?.status
            failureKey = status == 404 ? "scan.error_not_found" : ShortWriteFailure.textKey(error)
        }
    }

    /// Returns `true` when the server has the record.
    func save() async -> Bool {
        guard !isSaving, let target, let request = draft.request(target: target) else { return false }
        isSaving = true
        defer { isSaving = false }
        failureKey = nil
        do {
            _ = try await service.createCipLog(request)
        } catch where APIError.isAlreadySaved(error) {
            return true
        } catch {
            failureKey = ShortWriteFailure.textKey(error)
            return false
        }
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
        let service = LiveIPadE22CipPackagingService(api: live.api, workspace: live.workspace)
        let scan = LiveScanService(api: live.api, workspace: live.workspace)
        _store = State(initialValue: PhoneCipRecordStore(service: service, scan: scan, target: target))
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
            .confirmationDialog(UiText.text("cip.confirm"), isPresented: $confirms, titleVisibility: .visible) {
                Button(UiText.text("daily.save")) {
                    Task { await save() }
                }
            }
        }
        .sheet(isPresented: $scans) {
            BarcodeCaptureView { code in
                Task { await store.resolve(code) }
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
            DatePicker(IPadE22CipPackagingText.text("started_at_label"), selection: $store.draft.startedAt)
            DatePicker(IPadE22CipPackagingText.text("ended_at_label"), selection: $store.draft.endedAt)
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

    private func save() async {
        guard await store.save() else { return }
        await onSaved()
        dismiss()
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
