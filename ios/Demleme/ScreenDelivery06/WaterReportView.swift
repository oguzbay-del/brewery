import SwiftUI

struct WaterReportDraft: Sendable, Equatable {
    var profileName: String
    var ions: [DeliveryEditableField]
    var reportDate: String
    var documentLabel: String?
    var serverAnalysis: String?
    var reminder: String?

    var canSave: Bool {
        !profileName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

struct WaterReportView: View {
    @Binding var draft: WaterReportDraft
    let canWrite: Bool
    let copy: Copy
    let save: () -> Void

    struct Copy: Sendable {
        let title = DeliveryText(key: "water.report.title", fallback: "Water analysis report")
        let profile = DeliveryText(key: "water.report.profile", fallback: "Source water profile")
        let ions = DeliveryText(key: "water.report.ions", fallback: "Report values")
        let date = DeliveryText(key: "water.report.date", fallback: "Report date")
        let document = DeliveryText(key: "water.report.document", fallback: "Report document")
        let serverSummary = DeliveryText(key: "water.report.server_summary", fallback: "Server analysis")
        let reminder = DeliveryText(key: "water.report.reminder", fallback: "Reminder")
        let save = DeliveryText(key: "water.report.save", fallback: "Save")
        let readOnly = DeliveryText(
            key: "water.report.read_only",
            fallback: "The server granted read-only access. Report values cannot be saved."
        )
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e53") {
            Form {
                Section(copy.profile.localized()) {
                    TextField(copy.profile.localized(), text: $draft.profileName)
                        .accessibilityIdentifier("e53.profile_name")
                }
                Section(copy.ions.localized()) {
                    DeliveryEditGrid(fields: $draft.ions)
                }
                Section {
                    LabeledContent(copy.date.localized(), value: draft.reportDate)
                    if let documentLabel = draft.documentLabel {
                        LabeledContent(copy.document.localized(), value: documentLabel)
                    }
                    if let reminder = draft.reminder {
                        LabeledContent(copy.reminder.localized(), value: reminder)
                    }
                }
                if let serverAnalysis = draft.serverAnalysis {
                    Section(copy.serverSummary.localized()) {
                        Callout(tone: .info, title: serverAnalysis)
                            .accessibilityIdentifier("e53.server_analysis")
                    }
                }
                if !canWrite {
                    Section {
                        Callout(tone: .warning, title: copy.readOnly.localized())
                    }
                }
                Section {
                    Button(copy.save.localized(), action: save)
                        .buttonStyle(.gristoraPrimary)
                        .disabled(!canWrite || !draft.canSave)
                        .accessibilityIdentifier("e53.save")
                }
            }
            .scrollContentBackground(.hidden)
        }
    }
}

#if DEBUG
#Preview("E53 · light") {
    @Previewable @State var draft = WaterReportDraft(
        profileName: "Istanbul supply",
        ions: [
            DeliveryEditableField(
                id: "ca",
                label: DeliveryText(key: "water.calcium_ppm", fallback: "Calcium"),
                value: "38",
                unit: "mg/L"
            ),
            DeliveryEditableField(
                id: "mg",
                label: DeliveryText(key: "water.magnesium_ppm", fallback: "Magnesium"),
                value: "8",
                unit: "mg/L"
            ),
            DeliveryEditableField(
                id: "ph",
                label: DeliveryText(key: "water.ph", fallback: "Water pH"),
                value: "7.6"
            ),
        ],
        reportDate: "September 2026",
        documentLabel: "Water report.pdf",
        serverAnalysis: "Server ion-balance result: consistent",
        reminder: "6 months"
    )
    NavigationStack {
        WaterReportView(draft: $draft, canWrite: true, copy: .init()) {}
    }
}

#Preview("E53 · dark, high contrast") {
    @Previewable @State var draft = WaterReportDraft(
        profileName: "A long municipal source profile name",
        ions: [],
        reportDate: "September 2026",
        documentLabel: nil,
        serverAnalysis: nil,
        reminder: nil
    )
    NavigationStack {
        WaterReportView(draft: $draft, canWrite: false, copy: .init()) {}
    }
    .preferredColorScheme(.dark)
    .environment(\.colorSchemeContrast, .increased)
}
#endif
