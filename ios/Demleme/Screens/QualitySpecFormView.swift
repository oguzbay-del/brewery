import SwiftUI

/// The form of one target range (E21). A new range is for a parameter without one.
struct QualitySpecFormView: View {
    let store: QualitySpecsStore
    /// The range to change. `nil`: the form adds a range.
    let range: QualityTargetRange?

    @Environment(\.dismiss) private var dismiss
    @State private var draft: QualitySpecDraft
    @State private var issue: QualitySpecDraft.Issue?
    /// Not `nil` after the server asked for a reason.
    @State private var reasonBatches: [String]?
    @State private var reason = ""
    /// The choices when the form opened: the list changes behind the form after a save.
    @State private var parameters: [String]

    init(store: QualitySpecsStore, range: QualityTargetRange?, freeParameters: [String]) {
        self.store = store
        self.range = range
        let choices = range.map { [$0.parameter] } ?? freeParameters
        _parameters = State(initialValue: choices)
        _draft = State(
            initialValue: range.map { QualitySpecDraft($0) } ?? QualitySpecDraft(parameter: choices.first ?? "")
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                problems
                Section {
                    Picker(QualitySpecText.text("parameter"), selection: $draft.parameter) {
                        ForEach(parameters, id: \.self) { code in
                            Text(QualitySpecText.parameter(code)).tag(code)
                        }
                    }
                    .disabled(range != nil)
                    .accessibilityIdentifier("e21.spec.parameter")
                    limitField("min", text: $draft.minimum)
                    limitField("max", text: $draft.maximum)
                    TextField(QualitySpecText.text("note"), text: $draft.notes, axis: .vertical)
                        .accessibilityIdentifier("e21.spec.note")
                }
                if let reasonBatches {
                    Section(QualitySpecText.text("reason_title")) {
                        QualitySpecReasonField(batches: reasonBatches, reason: $reason)
                    }
                }
            }
            .disabled(store.isSaving)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { formToolbar }
        }
        .newRetryDraft("qualityspec_create")
        .interactiveDismissDisabled(store.isSaving)
        .accessibilityIdentifier("e21.spec.form")
    }

    @ViewBuilder
    private var problems: some View {
        if let issue {
            Callout(tone: .error, title: QualitySpecText.issue(issue))
                .accessibilityIdentifier("e21.spec.issue")
        } else if let notice = store.notice {
            Callout(tone: .error, title: QualitySpecText.notice(notice))
                .accessibilityIdentifier("e21.spec.error")
        }
    }

    @ToolbarContentBuilder
    private var formToolbar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(QualitySpecText.text("cancel"), action: cancel)
                .disabled(store.isSaving)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(saveTitle, action: save)
                .disabled(store.isSaving || (reasonBatches != nil && reason.nonEmpty == nil))
                .accessibilityIdentifier("e21.spec.save")
        }
    }

    private var title: String {
        guard let range else { return QualitySpecText.text("add_title") }
        return QualitySpecText.text("edit_title", ["parameter": QualitySpecText.parameter(range.parameter)])
    }

    private var saveTitle: String {
        if reasonBatches != nil { return QualitySpecText.text("reason_save") }
        return QualitySpecText.text(range == nil ? "add" : "save")
    }

    private func limitField(_ key: String, text: Binding<String>) -> some View {
        let label = "\(QualitySpecText.text(key)) (\(QualitySpecDraft.unit(draft.parameter)))"
        return LabeledContent(label) {
            TextField(label, text: text)
                .multilineTextAlignment(.trailing)
                .keyboardType(.decimalPad)
                .accessibilityIdentifier("e21.spec.\(key)")
        }
    }

    private func cancel() {
        store.clearNotice()
        dismiss()
    }

    private func save() {
        issue = draft.issue
        guard issue == nil else { return }
        let sentReason = reasonBatches == nil ? nil : reason
        Task {
            switch await store.save(draft, range: range, reason: sentReason) {
            case .saved, .closed: dismiss()
            case let .needsReason(batches): reasonBatches = batches
            case .failed: break
            }
        }
    }
}
