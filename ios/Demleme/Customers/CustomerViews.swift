import SwiftUI

/// A label and a server value. An empty value is not shown.
struct CustomerRow: View {
    let key: String
    let value: String?

    var body: some View {
        if let value, !value.isEmpty {
            LabeledContent(CustomerText.text(key), value: value)
        }
    }
}

/// A title with the values that are not empty below it.
struct CustomerLines: View {
    let title: String
    let detail: [String?]

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(title)
                .foregroundStyle(DemlemeColor.label)
            let text = detail.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
            if !text.isEmpty {
                Text(text)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
    }
}

struct CustomerFieldRow: View {
    let key: String
    @Binding var value: String
    var keyboard: UIKeyboardType = .default

    var body: some View {
        LabeledContent(CustomerText.text(key)) {
            TextField(CustomerText.text(key), text: $value, axis: .vertical)
                .multilineTextAlignment(.trailing)
                .keyboardType(keyboard)
                .autocorrectionDisabled()
                .accessibilityIdentifier("e65.field.\(key)")
        }
    }
}

/// An optional date in the contract form; empty is no date.
struct CustomerDateRow: View {
    let key: String
    @Binding var value: String

    var body: some View {
        Toggle(CustomerText.text(key), isOn: Binding(
            get: { !value.isEmpty },
            set: { value = $0 ? PurchasingFormat.string(from: Date()) : "" }
        ))
        if !value.isEmpty {
            DatePicker(
                CustomerText.text(key),
                selection: Binding(
                    get: { PurchasingFormat.date(from: value) ?? Date() },
                    set: { value = PurchasingFormat.string(from: $0) }
                ),
                displayedComponents: .date
            )
        }
    }
}

/// The frame of a customer form: error, fields, cancel and save.
struct CustomerFormFrame<Draft: CustomerFormDraft, Content: View>: View {
    @Environment(\.dismiss) private var dismiss
    private let title: String
    private let store: CustomerFormStore<Draft>
    private let content: () -> Content

    /// Explicit, because the private state makes the memberwise initializer private.
    init(title: String, store: CustomerFormStore<Draft>, @ViewBuilder content: @escaping () -> Content) {
        self.title = title
        self.store = store
        self.content = content
    }

    var body: some View {
        NavigationStack {
            Form {
                if let notice = store.notice {
                    Label(notice, systemImage: "exclamationmark.triangle")
                        .foregroundStyle(DemlemeColor.label)
                        .accessibilityIdentifier("e65.write_error")
                }
                content()
            }
            .navigationTitle(title)
            .toolbar {
                PurchasingFormToolbar(canSave: store.canSave, cancel: { dismiss() }, save: save)
            }
        }
    }

    private func save() {
        Task {
            if await store.submit() { dismiss() }
        }
    }
}
