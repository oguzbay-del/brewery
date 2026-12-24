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
        let saving = DeliveryText(key: "ingredient.custom.saving", fallback: "Saving")
        let failed = DeliveryText(
            key: "ingredient.custom.failed",
            fallback: "The server could not save the ingredient."
        )
        let retry = DeliveryText(key: "ingredient.custom.retry", fallback: "Try again")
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

/// Store-driven E52 screen. It maps `DeliveryScreenState` to the form,
/// a saving indicator, or a failure with the server `requestID`.
struct CustomIngredientScreen: View {
    @Bindable var store: CustomIngredientStore
    let copy: CustomIngredientView.Copy

    var body: some View {
        // One container for all states: the failed state must keep the retry key.
        ZStack {
            switch store.phase {
            case .loading:
                DeliveryScreen(title: copy.title, accessibilityID: "screen.e52") {
                    ProgressView(copy.saving.localized())
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .accessibilityIdentifier("e52.state.loading")
                }
            case let .failed(requestID):
                DeliveryScreen(title: copy.title, accessibilityID: "screen.e52") {
                    failure(requestID: requestID)
                }
            case .empty, .ready:
                CustomIngredientView(
                    draft: $store.draft,
                    canWrite: store.canWrite,
                    copy: copy,
                    save: { Task { await store.save() } }
                )
            }
        }
        .newRetryDraft("ingredient_create")
    }

    private func failure(requestID: String?) -> some View {
        VStack(spacing: DemlemeMetric.space2) {
            Image(systemName: "exclamationmark.triangle")
                .accessibilityHidden(true)
            Text(copy.failed.localized())
                .font(.headline)
            if let requestID {
                Text(requestID)
                    .font(.caption)
                    .textSelection(.enabled)
                    .accessibilityIdentifier("e52.requestID")
            }
            Button(copy.retry.localized()) {
                Task { await store.save() }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(!store.canWrite)
            .accessibilityIdentifier("e52.retry")
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("e52.state.failed")
    }
}

#if DEBUG
private struct PreviewCustomIngredientService: CustomIngredientService {
    func create(_ request: CustomIngredientRequest) async throws -> CustomIngredientSaved {
        CustomIngredientSaved(id: "preview", name: request.name)
    }

    func update(_ id: String, _ request: CustomIngredientRequest) async throws -> CustomIngredientSaved {
        CustomIngredientSaved(id: id, name: request.name)
    }
}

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

#Preview("E52 screen · store") {
    NavigationStack {
        CustomIngredientScreen(
            store: CustomIngredientStore(
                draft: CustomIngredientDraft(
                    kind: .fermentable,
                    name: "Local Pilsner",
                    manufacturer: "Region Malt",
                    origin: "Örebro, Sweden",
                    notes: "Private ingredient",
                    detail: []
                ),
                service: PreviewCustomIngredientService()
            ),
            copy: .init()
        )
    }
}
#endif
