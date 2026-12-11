import SwiftUI

/// One batch row in the lot trace report.
///
/// The row has no action. The caller supplies `title` and `detail` from the text catalog.
struct PhoneLotTraceRow: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let detail: String?
}

/// Data for one lot and the batches that used it.
///
/// All user-visible text comes from the caller, so the view keeps no product text.
struct PhoneLotTracePresentation: Equatable, Sendable {
    let title: String
    let lotFields: [PhoneCompactField]
    let batchesTitle: String
    let batches: [PhoneLotTraceRow]
    let emptyMessage: String
}

/// Read-only E50 lot traceability adapter for the phone.
///
/// The view shows fields and batches only. It has no action, no export and no print control.
/// The API report operation is missing (#991). The view does not call the API itself.
struct PhoneLotTraceView: View {
    let presentation: PhoneLotTracePresentation

    private var rootID: String { "phone.\(PhoneScreenKey.e50.rawValue)" }

    var body: some View {
        List {
            if !presentation.lotFields.isEmpty {
                Section {
                    ForEach(presentation.lotFields) { field in
                        LabeledContent(field.label) {
                            Text(field.value)
                                .multilineTextAlignment(.trailing)
                        }
                        .accessibilityIdentifier("\(rootID).field.\(field.id)")
                    }
                }
            }

            Section {
                if presentation.batches.isEmpty {
                    Text(presentation.emptyMessage)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("\(rootID).empty")
                } else {
                    ForEach(presentation.batches) { batch in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(batch.title)
                            if let detail = batch.detail {
                                Text(detail)
                                    .font(.footnote)
                                    .foregroundStyle(DemlemeColor.label2)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("\(rootID).batch.\(batch.id)")
                    }
                }
            } header: {
                Text(presentation.batchesTitle)
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(presentation.title)
        .accessibilityIdentifier(rootID)
    }
}

#if DEBUG
#Preview("Phone E50 lot trace · EN") {
    NavigationStack {
        PhoneLotTraceView(
            presentation: PhoneLotTracePresentation(
                title: "Lot trace",
                lotFields: [
                    PhoneCompactField(id: "lot", label: "Lot", value: "L-2026-014"),
                    PhoneCompactField(id: "state", label: "State", value: "Closed"),
                ],
                batchesTitle: "Batches",
                batches: [
                    PhoneLotTraceRow(id: "batch-1", title: "IPA 12", detail: "2026-11-02"),
                    PhoneLotTraceRow(id: "batch-2", title: "Pale ale 7", detail: "2026-11-08"),
                ],
                emptyMessage: "No batch used this lot."
            )
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
