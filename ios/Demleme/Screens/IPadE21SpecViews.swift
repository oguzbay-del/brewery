import SwiftUI

/// The form sheet of one target range. `spec == nil`: a new range.
struct IPadE21SpecFormItem: Identifiable {
    let spec: QualitySpec?

    var id: String { spec.map { "\($0.id)/\($0.version)" } ?? "new" }
}

/// The target ranges of the recipe with add, change and delete (E21, `release.approve`).
struct IPadE21SpecSection: View {
    let store: IPadE21SpecStore
    let specs: [QualitySpec]
    /// Reads the quality record again after a write: the ranges decide the result state.
    let changed: @MainActor () async -> Void

    @State private var form: IPadE21SpecFormItem?
    @State private var deleting: QualitySpec?

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            if specs.isEmpty {
                Text(UiText.text("e21.quality.spec.empty"))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(specs) { spec in
                row(spec)
            }
            if !store.freeParameters.isEmpty {
                Button(UiText.text("e21.quality.spec.add_title")) {
                    form = IPadE21SpecFormItem(spec: nil)
                }
                .buttonStyle(.gristoraSecondary)
                .disabled(store.isSaving)
                .accessibilityIdentifier("e21.quality.spec.add")
            }
        }
        .sheet(item: $form) { item in
            IPadE21SpecForm(store: store, editing: item.spec, changed: changed)
        }
        .confirmationDialog(
            UiText.text("e21.quality.spec.delete_title"),
            isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }),
            titleVisibility: .visible,
            presenting: deleting
        ) { spec in
            Button(UiText.text("e21.quality.spec.delete"), role: .destructive) {
                Task {
                    await store.delete(spec)
                    await changed()
                }
            }
            Button(UiText.text("e21.quality.spec.cancel"), role: .cancel) {}
        } message: { spec in
            Text("\(name(spec.parameter))\n\(UiText.text("e21.quality.spec.delete_description"))")
        }
    }

    private func row(_ spec: QualitySpec) -> some View {
        HStack(spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(name(spec.parameter))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
                Text("\(range(spec)) \(QualityParameter.unit(spec.parameter))")
                    .font(.body)
                    .foregroundStyle(DemlemeColor.label)
                if let notes = spec.notes {
                    Text(notes)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            Button(UiText.text("e21.quality.spec.edit")) {
                form = IPadE21SpecFormItem(spec: spec)
            }
            .buttonStyle(.gristoraSecondary)
            .accessibilityLabel("\(UiText.text("e21.quality.spec.edit")): \(name(spec.parameter))")
            .accessibilityIdentifier("e21.quality.spec.edit.\(spec.parameter)")
            Button(UiText.text("e21.quality.spec.delete")) {
                deleting = spec
            }
            .buttonStyle(.gristoraSecondary)
            .accessibilityLabel("\(UiText.text("e21.quality.spec.delete")): \(name(spec.parameter))")
            .accessibilityIdentifier("e21.quality.spec.delete.\(spec.parameter)")
        }
        .disabled(store.isSaving)
        .padding(DemlemeMetric.space3)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }

    private func name(_ parameter: String) -> String {
        UiText.text("e21.quality.metric.\(parameter)")
    }

    private func range(_ spec: QualitySpec) -> String {
        switch (spec.minimum.map { IPadE21SpecDraft.text($0) }, spec.maximum.map { IPadE21SpecDraft.text($0) }) {
        case let (lower?, upper?): "\(lower)–\(upper)"
        case let (lower?, nil): "≥ \(lower)"
        case let (nil, upper?): "≤ \(upper)"
        case (nil, nil): "—"
        }
    }
}

private struct IPadE21SpecForm: View {
    let store: IPadE21SpecStore
    let editing: QualitySpec?
    let changed: @MainActor () async -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var draft: IPadE21SpecDraft
    @State private var inputError: String?

    init(store: IPadE21SpecStore, editing: QualitySpec?, changed: @escaping @MainActor () async -> Void) {
        self.store = store
        self.editing = editing
        self.changed = changed
        _draft = State(
            initialValue: editing.map { IPadE21SpecDraft(spec: $0) }
                ?? IPadE21SpecDraft(parameter: store.freeParameters.first ?? "og")
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                Picker(UiText.text("e21.quality.spec.parameter"), selection: $draft.parameter) {
                    ForEach(editing.map { [$0.parameter] } ?? store.freeParameters, id: \.self) { parameter in
                        Text(UiText.text("e21.quality.metric.\(parameter)")).tag(parameter)
                    }
                }
                .disabled(editing != nil)
                limitField("e21.quality.spec.min", text: $draft.minimum, identifier: "min")
                limitField("e21.quality.spec.max", text: $draft.maximum, identifier: "max")
                TextField(UiText.text("e21.quality.spec.note"), text: $draft.notes, axis: .vertical)
                    .accessibilityIdentifier("e21.quality.spec.note")
                if let message = inputError ?? store.noticeKey.map({ UiText.text($0) }) {
                    Callout(tone: .error, title: message)
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("e21.quality.spec.cancel")) { dismiss() }
                    .disabled(store.isSaving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(UiText.text(editing == nil ? "e21.quality.spec.add" : "e21.quality.spec.save")) {
                        submit()
                    }
                    .disabled(store.isSaving)
                    .accessibilityIdentifier("e21.quality.spec.save")
                }
            }
        }
        .interactiveDismissDisabled(store.isSaving)
        .onAppear { store.formOpened() }
        .onDisappear { store.formClosed() }
        .newRetryDraft("qualityspec_create")
    }

    private var title: String {
        guard let editing else { return UiText.text("e21.quality.spec.add_title") }
        return UiText.text(
            "e21.quality.spec.edit_title",
            ["parameter": UiText.text("e21.quality.metric.\(editing.parameter)")]
        )
    }

    private func limitField(_ key: String, text: Binding<String>, identifier: String) -> some View {
        LabeledContent(UiText.text(key)) {
            HStack(spacing: DemlemeMetric.space1) {
                TextField(UiText.text(key), text: text)
                    .keyboardType(.decimalPad)
                    .multilineTextAlignment(.trailing)
                    .accessibilityIdentifier("e21.quality.spec.\(identifier)")
                Text(QualityParameter.unit(draft.parameter))
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
    }

    private func submit() {
        let values: QualitySpecValues
        do throws(IPadE21SpecDraft.Problem) {
            values = try draft.values()
        } catch {
            inputError = message(error)
            return
        }
        inputError = nil
        Task {
            let close = await store.save(values, parameter: draft.parameter, editing: editing)
            guard close else { return }
            await changed()
            dismiss()
        }
    }

    private func message(_ problem: IPadE21SpecDraft.Problem) -> String {
        switch problem {
        case let .unreadable(field):
            DailyInput.invalidMessage(UiText.text("e21.quality.spec.\(field)"))
        case .limitRequired:
            UiText.text("e21.quality.spec.limit_required")
        case .orderInvalid:
            UiText.text("e21.quality.spec.order_invalid")
        case .notesTooLong:
            UiText.text("e21.quality.spec.note_too_long", ["max": String(IPadE21SpecDraft.notesLimit)])
        }
    }
}
