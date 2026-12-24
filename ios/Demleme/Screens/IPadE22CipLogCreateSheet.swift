import Foundation
import SwiftUI

struct IPadE22CipLogCreateSheet: View {
    let service: any IPadE22CipPackagingService
    let onCreated: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var targetKind = "vessel"
    @State private var targetIDs = ""
    @State private var program = ""
    @State private var startedAt = ""
    @State private var endedAt = ""
    @State private var result = "pass"
    @State private var chemical = ""
    @State private var concentration = ""
    @State private var temperature = ""
    @State private var note = ""
    @State private var isSaving = false
    @State private var failureText: String?

    var body: some View {
        NavigationStack {
            Form {
                targetSection
                detailSection
                failureSection
            }
            .navigationTitle(IPadE22CipPackagingText.text("create_cip_title"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(IPadE22CipPackagingText.text("cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(IPadE22CipPackagingText.text("confirm")) {
                        Task { await save() }
                    }
                    .disabled(isSaving)
                }
            }
        }
        .newRetryDraft("cip_log_create")
    }

    @ViewBuilder
    private var targetSection: some View {
        Section {
            Picker(
                IPadE22CipPackagingText.text("target_kind_label"),
                selection: $targetKind
            ) {
                Text(IPadE22CipPackagingText.text("target_kind_vessel"))
                    .tag("vessel")
                Text(IPadE22CipPackagingText.text("target_kind_container"))
                    .tag("container")
            }
            TextField(IPadE22CipPackagingText.text("target_ids_label"), text: $targetIDs)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            TextField(IPadE22CipPackagingText.text("program_label"), text: $program)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            TextField(IPadE22CipPackagingText.text("started_at_label"), text: $startedAt)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            TextField(IPadE22CipPackagingText.text("ended_at_label"), text: $endedAt)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            Picker(IPadE22CipPackagingText.text("result_label"), selection: $result) {
                Text(IPadE22CipPackagingText.text("result_pass"))
                    .tag("pass")
                Text(IPadE22CipPackagingText.text("result_fail"))
                    .tag("fail")
            }
        }
    }

    @ViewBuilder
    private var detailSection: some View {
        Section {
            TextField(IPadE22CipPackagingText.text("chemical_label"), text: $chemical)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            TextField(
                IPadE22CipPackagingText.text("concentration_label"),
                text: $concentration
            )
            .keyboardType(.decimalPad)
            TextField(
                IPadE22CipPackagingText.text("temperature_label"),
                text: $temperature
            )
            .keyboardType(.decimalPad)
            TextField(IPadE22CipPackagingText.text("note_label"), text: $note)
        }
    }

    @ViewBuilder
    private var failureSection: some View {
        if let failureText {
            Section {
                Text(failureText).foregroundStyle(DemlemeColor.tint)
            }
        }
    }

    private func save() async {
        isSaving = true
        failureText = nil
        defer { isSaving = false }
        guard
            !program.isEmpty,
            let start = Self.date(startedAt),
            let end = Self.date(endedAt)
        else {
            failureText = IPadE22CipPackagingText.text("error_title")
            return
        }
        if let label = Self.unreadableLabel(concentration: concentration, temperature: temperature) {
            failureText = DailyInput.invalidMessage(IPadE22CipPackagingText.text(label))
            return
        }
        do {
            _ = try await service.createCipLog(
                CipLogCreateRequest(
                    targetKind: targetKind,
                    targetIDs: Self.ids(targetIDs),
                    program: program,
                    startedAt: start,
                    endedAt: end,
                    result: result,
                    chemical: chemical.isEmpty ? nil : chemical,
                    concentration: DailyInput.amount(concentration),
                    temperature: DailyInput.number(temperature),
                    note: note.isEmpty ? nil : note
                )
            )
            onCreated()
        } catch {
            failureText = IPadE22CipPackagingText.text("error_title")
        }
    }

    /// The label key of the first optional number field that has text which is not a number.
    static func unreadableLabel(concentration: String, temperature: String) -> String? {
        if DailyInput.isUnreadableAmount(concentration) { return "concentration_label" }
        return DailyInput.isUnreadable(temperature) ? "temperature_label" : nil
    }

    private static func ids(_ text: String) -> [String] {
        text.split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    private static func date(_ text: String) -> Date? {
        ISO8601DateFormatter().date(from: text)
    }
}
