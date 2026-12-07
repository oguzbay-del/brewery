import SwiftUI

struct PhoneTankDetailField: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let value: String
}

struct PhoneTankDetailRow: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let subtitle: String
}

struct PhoneTankDetailPresentation: Equatable, Sendable {
    let title: String
    let fields: [PhoneTankDetailField]
    let batches: [PhoneTankDetailRow]
    let emptyBatchesMessage: String
}

/// Read-only tank detail for iPhone (E49).
/// This view has no write action. Transfer, split and merge are not available.
struct PhoneTankDetailView: View {
    let presentation: PhoneTankDetailPresentation

    private var rootID: String { "phone.\(PhoneScreenKey.e49.rawValue)" }

    var body: some View {
        List {
            if !presentation.fields.isEmpty {
                Section {
                    ForEach(presentation.fields) { field in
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
                    Text(presentation.emptyBatchesMessage)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("\(rootID).batches.empty")
                } else {
                    ForEach(presentation.batches) { batch in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(batch.title)
                            Text(batch.subtitle)
                                .font(.subheadline)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                        .accessibilityIdentifier("\(rootID).batch.\(batch.id)")
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(presentation.title)
        .accessibilityIdentifier(rootID)
    }
}

#if DEBUG
#Preview("Phone E49 tank detail · EN") {
    NavigationStack {
        PhoneTankDetailView(
            presentation: PhoneTankDetailPresentation(
                title: "Tank 3",
                fields: [
                    PhoneTankDetailField(id: "capacity", label: "Capacity", value: "500 L"),
                    PhoneTankDetailField(id: "status", label: "Status", value: "Fermenting"),
                ],
                batches: [
                    PhoneTankDetailRow(id: "b1", title: "IPA #42", subtitle: "Day 3"),
                ],
                emptyBatchesMessage: "No batch in this tank."
            )
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
