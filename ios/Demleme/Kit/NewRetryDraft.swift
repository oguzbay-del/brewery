import SwiftUI

/// A form that opens is a new draft. An equal write from it must not use the key of an older
/// write whose answer was lost, else the server does not do it.
private struct NewRetryDraft: ViewModifier {
    let operations: [String]
    @State private var opened = false

    func body(content: Content) -> some View {
        content.onAppear {
            // One time for each form: a return to the same form keeps its key.
            guard !opened else { return }
            opened = true
            operations.forEach { RetryKeys.shared.forget(operation: $0) }
        }
    }
}

extension View {
    /// Releases the retry keys of `operations` when this form opens.
    func newRetryDraft(_ operations: String...) -> some View {
        modifier(NewRetryDraft(operations: operations))
    }
}
