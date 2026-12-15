import SwiftUI

/// Read-only compact phone adapter for the E20 approval queue.
/// The API `approval queue read` is not available yet (#1009).
/// This view shows the pending approval list only and offers no write action.
struct PhoneE20CompactView: View {
    let presentation: PhoneCompactPresentation

    private var screenID: String { presentation.screen.rawValue.lowercased() }

    var body: some View {
        List {
            if presentation.sections.isEmpty {
                Text(presentation.title)
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                ForEach(presentation.sections) { section in
                    Section {
                        ForEach(section.fields) { field in
                            LabeledContent(field.label) {
                                Text(field.value)
                                    .multilineTextAlignment(.trailing)
                            }
                            .accessibilityIdentifier("phone.\(screenID).field.\(field.id)")
                        }
                    } header: {
                        Text(section.title)
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(presentation.title)
        .accessibilityIdentifier("phone.\(screenID).screen")
    }
}

#if DEBUG
#Preview("Phone E20 approvals · read only") {
    NavigationStack {
        PhoneE20CompactView(
            presentation: PhoneCompactPresentation(
                screen: .e20,
                title: "Approvals",
                sections: [],
                actions: []
            )
        )
    }
}
#endif
