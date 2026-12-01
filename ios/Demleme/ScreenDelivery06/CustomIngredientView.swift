import SwiftUI

enum IngredientKind: String, CaseIterable, Identifiable, Sendable {
    case malt
    case hop
    case yeast
    case other

    var id: String { rawValue }
}

struct CustomIngredientDraft: Sendable, Equatable {
    var kind: IngredientKind
    var name: String
    var producer: String
    var family: String
    var template: String
    var analysis: [DeliveryEditableField]

    var canSave: Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

struct CustomIngredientView: View {
    @Binding var draft: CustomIngredientDraft
    let canWrite: Bool
    let copy: Copy
    let save: () -> Void

    struct Copy: Sendable {
        let title = DeliveryText(key: "ingredient.custom.title", fallback: "New ingredient")
        let name = DeliveryText(key: "ingredient.custom.name", fallback: "Name")
        let producer = DeliveryText(key: "ingredient.custom.producer", fallback: "Producer")
        let family = DeliveryText(key: "ingredient.custom.family", fallback: "Type")
        let template = DeliveryText(key: "ingredient.custom.template", fallback: "Start from")
        let analysis = DeliveryText(key: "ingredient.custom.analysis", fallback: "Analysis from technical sheet")
        let save = DeliveryText(key: "ingredient.custom.save", fallback: "Save")
        let privateNote = DeliveryText(
            key: "ingredient.custom.private_note",
            fallback: "This ingredient is available only in this workspace."
        )
        let readOnly = DeliveryText(
            key: "ingredient.custom.read_only",
            fallback: "The server granted read-only access. New ingredients cannot be saved."
        )
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e52") {
            Form {
                Section {
                    Picker(copy.family.localized(), selection: $draft.kind) {
                        ForEach(IngredientKind.allCases) { kind in
                            Text(kindText(kind)).tag(kind)
                        }
                    }
                    .pickerStyle(.segmented)
                    .accessibilityIdentifier("e52.kind")
                    TextField(copy.name.localized(), text: $draft.name)
                        .accessibilityIdentifier("e52.name")
                    TextField(copy.producer.localized(), text: $draft.producer)
                    TextField(copy.family.localized(), text: $draft.family)
                    TextField(copy.template.localized(), text: $draft.template)
                }
                Section(copy.analysis.localized()) {
                    DeliveryEditGrid(fields: $draft.analysis)
                }
                Section {
                    Callout(
                        tone: .info,
                        title: copy.privateNote.localized()
                    )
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
                        .accessibilityIdentifier("e52.save")
                }
            }
            .scrollContentBackground(.hidden)
        }
    }

    private func kindText(_ kind: IngredientKind) -> String {
        DeliveryText(
            key: "ingredient.kind.\(kind.rawValue)",
            fallback: kind.rawValue.capitalized
        ).localized()
    }
}

#if DEBUG
#Preview("E52 · light") {
    @Previewable @State var draft = CustomIngredientDraft(
        kind: .malt,
        name: "Local Pilsner",
        producer: "Region Malt",
        family: "Base malt",
        template: "Pilsner malt",
        analysis: [
            DeliveryEditableField(
                id: "extract",
                label: DeliveryText(key: "ingredient.extract", fallback: "Extract"),
                value: "81.0",
                unit: "%"
            ),
            DeliveryEditableField(
                id: "colour",
                label: DeliveryText(key: "ingredient.colour", fallback: "Colour"),
                value: "3.5",
                unit: "EBC"
            ),
        ]
    )
    NavigationStack {
        CustomIngredientView(draft: $draft, canWrite: true, copy: .init()) {}
    }
}

#Preview("E52 · dark, long name") {
    @Previewable @State var draft = CustomIngredientDraft(
        kind: .malt,
        name: "A very long local malt name for Dynamic Type",
        producer: "",
        family: "",
        template: "",
        analysis: []
    )
    NavigationStack {
        CustomIngredientView(draft: $draft, canWrite: false, copy: .init()) {}
    }
    .preferredColorScheme(.dark)
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
