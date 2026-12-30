import SwiftUI

/// The sheet of a form: cancel, save, the field issues, the server notice and deactivation.
struct TradeFormSheet<Fields: View>: View {
    let title: String
    let notice: String?
    let isWriting: Bool
    let save: @MainActor () async throws -> Bool
    let deactivate: (@MainActor () async -> Bool)?
    let fields: () -> Fields

    @Environment(\.dismiss) private var dismiss
    @State private var issues: [TradeIssue] = []
    @State private var confirmDeactivate = false

    /// Explicit, because the private state above makes the memberwise initializer private.
    init(
        title: String,
        notice: String?,
        isWriting: Bool,
        save: @escaping @MainActor () async throws -> Bool,
        deactivate: (@MainActor () async -> Bool)? = nil,
        @ViewBuilder fields: @escaping () -> Fields
    ) {
        self.title = title
        self.notice = notice
        self.isWriting = isWriting
        self.save = save
        self.deactivate = deactivate
        self.fields = fields
    }

    var body: some View {
        NavigationStack {
            Form {
                if !issues.isEmpty || notice != nil {
                    Section {
                        ForEach(Array(issues.enumerated()), id: \.offset) { _, issue in
                            Callout(tone: .error, title: TradeText.issue(issue))
                        }
                        if let notice {
                            Callout(tone: .error, title: notice)
                        }
                    }
                }
                fields()
                if deactivate != nil {
                    Section {
                        Button(TradeText.deactivate, role: .destructive) {
                            confirmDeactivate = true
                        }
                        .disabled(isWriting)
                    }
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(TradeText.cancel) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(TradeText.save) {
                        Task { await submit() }
                    }
                    .disabled(isWriting)
                }
            }
            .confirmationDialog(
                TradeText.deactivateMessage, isPresented: $confirmDeactivate, titleVisibility: .visible
            ) {
                Button(TradeText.deactivate, role: .destructive) {
                    Task {
                        if let deactivate, await deactivate() { dismiss() }
                    }
                }
                Button(TradeText.cancel, role: .cancel) {}
            }
        }
    }

    private func submit() async {
        issues = []
        do {
            if try await save() { dismiss() }
        } catch let invalid as TradeInvalid {
            issues = invalid.issues
        } catch {
            issues = []
        }
    }
}

/// A form field with a visible label.
struct TradeTextField: View {
    let label: String
    @Binding var text: String
    var keyboard: UIKeyboardType = .default

    var body: some View {
        LabeledContent(label) {
            TextField(label, text: $text)
                .keyboardType(keyboard)
                .multilineTextAlignment(.trailing)
        }
    }
}
