import SwiftUI

/// Compact phone adapter for E25 yeast management. Read-only.
struct PhoneE25CompactView: View {
    let presentation: PhoneCompactPresentation

    private var rootID: String {
        "phone.\(presentation.screen.rawValue.lowercased())"
    }

    var body: some View {
        List {
            if presentation.sections.isEmpty {
                Text(presentation.title)
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                ForEach(presentation.sections) { section in
                    Section(header: Text(section.title)) {
                        ForEach(section.fields) { field in
                            LabeledContent(field.label) {
                                Text(field.value)
                                    .multilineTextAlignment(.trailing)
                            }
                            .accessibilityIdentifier("\(rootID).field.\(field.id)")
                        }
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
#Preview("Phone E25 yeast · EN") {
    NavigationStack {
        PhoneE25CompactView(
            presentation: PhoneCompactPresentation(
                screen: .e25,
                title: "Yeast",
                sections: [],
                actions: []
            )
        )
    }
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
