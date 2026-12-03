import SwiftUI

enum IngredientKind: String, CaseIterable, Identifiable, Sendable {
    case fermentable
    case hop
    case yeast
    case misc

    var id: String { rawValue }
}

struct CustomIngredientDraft: Sendable, Equatable {
    var kind: IngredientKind
    var name: String
    var manufacturer: String
    var origin: String
    var notes: String
    var detail: [DeliveryEditableField]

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
        let kind = DeliveryText(key: "ingredient.custom.kind", fallback: "Kind")
        let manufacturer = DeliveryText(key: "ingredient.custom.manufacturer", fallback: "Manufacturer")
        let origin = DeliveryText(key: "ingredient.custom.origin", fallback: "Origin")
        let notes = DeliveryText(key: "ingredient.custom.notes", fallback: "Notes")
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
                    Picker(copy.kind.localized(), selection: $draft.kind) {
                        ForEach(IngredientKind.allCases) { kind in
                            Text(kindText(kind)).tag(kind)
                        }
                    }
                    .pickerStyle(.segmented)
                    .accessibilityIdentifier("e52.kind")
                    TextField(copy.name.localized(), text: $draft.name)
                        .accessibilityIdentifier("e52.name")
                    TextField(copy.manufacturer.localized(), text: $draft.manufacturer)
                    TextField(copy.origin.localized(), text: $draft.origin)
                    TextField(copy.notes.localized(), text: $draft.notes, axis: .vertical)
                        .lineLimit(3...6)
                }
                Section(copy.analysis.localized()) {
                    DeliveryEditGrid(fields: $draft.detail)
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
        kind: .fermentable,
        name: "Local Pilsner",
        manufacturer: "Region Malt",
        origin: "Örebro, Sweden",
        notes: "Private ingredient",
        detail: [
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
        kind: .fermentable,
        name: "A very long local malt name for Dynamic Type",
        manufacturer: "",
        origin: "",
        notes: "",
        detail: []
    )
    NavigationStack {
        CustomIngredientView(draft: $draft, canWrite: false, copy: .init()) {}
    }
    .preferredColorScheme(.dark)
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}
#endif
