import SwiftUI

struct PhoneCompactScreen: View {
    let presentation: PhoneCompactPresentation
    let onAction: (PhoneCompactAction) -> Void

    var body: some View {
        if presentation.screen == .e15 {
            PhoneE15CompactView(
                presentation: PhoneE15Presentation(
                    title: presentation.title,
                    fields: e15Fields,
                    actions: presentation.permittedActions
                ),
                onAction: onAction
            )
        } else if presentation.screen == .e20 {
            PhoneE20CompactView(presentation: presentation)
        } else if PhoneScreenScope.hasAdapter(for: presentation.screen) {
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    Text(presentation.title)
                        .font(.title2.bold())
                        .accessibilityAddTraits(.isHeader)
                        .accessibilityIdentifier("phone.\(screenID).title")

                    ForEach(presentation.sections) { section in
                        compactSection(section)
                    }

                    ForEach(presentation.permittedActions) { action in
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
                        .buttonStyle(.gristoraPrimary)
                        .accessibilityIdentifier("phone.\(screenID).action.\(action.id)")
                    }
                }
                .padding(DemlemeMetric.space4)
            }
            .background(DemlemeColor.bg.ignoresSafeArea())
            .accessibilityIdentifier("phone.\(screenID).screen")
        } else {
            EmptyView()
        }
    }

    private var screenID: String { presentation.screen.rawValue.lowercased() }

    private var e15Fields: [PhoneE15Field] {
        presentation.sections.flatMap { section in
            section.fields.map { field in
                PhoneE15Field(id: field.id, label: field.label, value: field.value)
            }
        }
    }

    @ViewBuilder
    private func compactSection(_ section: PhoneCompactSection) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(section.title)
                .font(.headline)
                .accessibilityAddTraits(.isHeader)
            ForEach(section.fields) { field in
                LabeledContent(field.label) {
                    Text(field.value)
                        .multilineTextAlignment(.trailing)
                }
                .font(.subheadline)
                .accessibilityIdentifier("phone.\(screenID).field.\(field.id)")
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
    }
}
