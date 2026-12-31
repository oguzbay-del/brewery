import SwiftUI

/// The three states of a Purchasing screen.
struct PurchasingStateView<Value: Equatable & Sendable, Content: View>: View {
    let phase: PurchasingPhase<Value>
    let retry: () -> Void
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        switch phase {
        case .loading:
            StateView(kind: .loading, title: PurchasingText.text("loading"))
        case let .failed(failure):
            StateView(
                kind: failure == .permission ? .permission : .error,
                title: PurchasingText.text("error_title"),
                message: failure.message,
                actionTitle: PurchasingText.text("retry"),
                action: retry
            )
        case let .loaded(value):
            content(value)
        }
    }
}

/// A label and a server value. An empty value is not shown.
struct PurchasingRow: View {
    let key: String
    let value: String?

    var body: some View {
        if let value, !value.isEmpty {
            LabeledContent(PurchasingText.text(key), value: value)
        }
    }
}

/// Tells that a list does not show all records.
struct PurchasingMoreNotice: View {
    let hasMore: Bool

    var body: some View {
        if hasMore {
            Label(PurchasingText.text("more_records"), systemImage: "ellipsis.circle")
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityIdentifier("purchasing.more_records")
        }
    }
}

/// The error of a part of a card that did not load.
struct PurchasingLoadFailureRows: View {
    let failure: PurchasingFailure?
    let retry: () -> Void

    var body: some View {
        if let failure {
            Label(failure.message, systemImage: "exclamationmark.triangle")
                .foregroundStyle(DemlemeColor.label)
                .accessibilityIdentifier("purchasing.load_error")
            Button(PurchasingText.text("retry"), action: retry)
        }
    }
}

/// The error of a failed write, in the form that sent it.
struct PurchasingFailureSection: View {
    let failure: PurchasingFailure?

    var body: some View {
        if let failure {
            Section {
                Label(failure.message, systemImage: "exclamationmark.triangle")
                    .foregroundStyle(DemlemeColor.label)
                    .accessibilityIdentifier("purchasing.write_error")
            }
        }
    }
}

struct PurchasingFieldRow: View {
    let key: String
    @Binding var value: String
    var keyboard: UIKeyboardType = .default

    var body: some View {
        LabeledContent(PurchasingText.text(key)) {
            TextField(PurchasingText.text(key), text: $value)
                .multilineTextAlignment(.trailing)
                .keyboardType(keyboard)
                .autocorrectionDisabled()
                .accessibilityIdentifier("purchasing.field.\(key)")
        }
    }
}

/// Cancel and save buttons of a form sheet.
struct PurchasingFormToolbar: ToolbarContent {
    let canSave: Bool
    let cancel: () -> Void
    let save: () -> Void

    var body: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(PurchasingText.text("close_form"), action: cancel)
        }
        ToolbarItem(placement: .confirmationAction) {
            Button(PurchasingText.text("save"), action: save)
                .disabled(!canSave)
                .accessibilityIdentifier("purchasing.save")
        }
    }
}
