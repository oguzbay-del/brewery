import SwiftUI

/// Field in the E15 batch summary read model.
struct PhoneE15Field: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let value: String
}

/// Presentation data for the E15 batch summary screen.
///
/// The actions come from `PhoneCompactPresentation.permittedActions`.
/// The scope filter removes actions that the plan does not approve.
struct PhoneE15Presentation: Equatable {
    let title: String
    let fields: [PhoneE15Field]
    let actions: [PhoneCompactAction]
}

/// Compact phone adapter for the E15 batch summary screen.
///
/// Show the `batch_summary` read model. The two short actions are the tasting
/// note and the calibration acceptance. The API write operations are missing
/// (issue #866). The caller decides what to do with an action.
struct PhoneE15CompactView: View {
    let presentation: PhoneE15Presentation
    let onAction: (PhoneCompactAction) -> Void

    private let rootID = "phone.e15"

    var body: some View {
        List {
            if presentation.fields.isEmpty {
                Text(presentation.title)
                    .foregroundStyle(DemlemeColor.label2)
            } else {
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

            if !presentation.actions.isEmpty {
                Section {
                    ForEach(presentation.actions) { action in
                        Button {
                            onAction(action)
                        } label: {
                            Label {
                                Text(action.title)
                            } icon: {
                                if let systemImage = action.systemImage {
                                    Image(systemName: systemImage)
                                }
                            }
                        }
                        .accessibilityIdentifier("\(rootID).action.\(action.id)")
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(presentation.title)
        .accessibilityIdentifier("\(rootID).screen")
    }
}

#if DEBUG
#Preview("Phone E15 batch summary · EN") {
    NavigationStack {
        PhoneE15CompactView(
            presentation: PhoneE15Presentation(
                title: "Batch summary",
                fields: [
                    PhoneE15Field(id: "og", label: "Original gravity", value: "1.052"),
                    PhoneE15Field(id: "fg", label: "Final gravity", value: "1.012"),
                    PhoneE15Field(id: "abv", label: "ABV", value: "5.2%"),
                ],
                actions: []
            ),
            onAction: { _ in }
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
