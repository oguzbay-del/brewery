import SwiftUI

/// The new request form of E63, with the optional 72 hour access for the support team.
struct NewSupportRequestView: View {
    let store: SupportStore
    let text: SupportScreenText
    /// `nil` hides the access switch (previews).
    var access: SupportAccessStore?
    var onCreated: () -> Void = {}

    @Environment(\.dismiss) private var dismiss
    @State private var kind = "question"
    @State private var topic = "recipes"
    @State private var title = ""
    @State private var messageBody = ""
    /// Off at first: the user gives access only on purpose.
    @State private var givesAccess = false
    @State private var isSending = false
    @State private var ceremonies = SystemSignInCeremonies()

    private var draft: NewSupportRequest {
        NewSupportRequest(
            kind: kind,
            topic: topic,
            title: title,
            body: messageBody,
            relatedRecordKind: nil,
            relatedRecordID: nil
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                Picker(text.kindLabel, selection: $kind) {
                    ForEach(["question", "bug", "improvement", "request"], id: \.self) { value in
                        Text(text.kind(value)).tag(value)
                    }
                }
                .pickerStyle(.segmented)
                .accessibilityLabel(text.kindLabel)
                .accessibilityIdentifier("support.create.kind")
                Picker(text.topicLabel, selection: $topic) {
                    ForEach(["account", "subscription", "recipes", "device", "other"], id: \.self) { value in
                        Text(text.topic(value)).tag(value)
                    }
                }
                Section {
                    TextField(text.titlePlaceholder, text: $title, axis: .vertical)
                        .lineLimit(2)
                        .accessibilityLabel(text.titleLabel)
                        .accessibilityIdentifier("support.create.title")
                    TextEditor(text: $messageBody)
                        .frame(minHeight: 120)
                        .accessibilityLabel(text.messagePlaceholder)
                        .accessibilityIdentifier("support.create.body")
                }
                if access?.canGrant == true {
                    Section {
                        Toggle(SupportAccessText.text(.giveToRequest), isOn: $givesAccess)
                            .accessibilityIdentifier("support.create.access")
                    } footer: {
                        Text(SupportAccessText.text(.giveToRequestHint))
                    }
                }
                if let failure = store.actionFailure {
                    let value = text.failure(failure)
                    Callout(tone: .error, title: value.title, message: value.message)
                        .accessibilityIdentifier("support.create.error")
                }
            }
            .navigationTitle(text.newRequestTitle)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(text.cancelButton) { dismiss() }
                        .disabled(isSending)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(text.sendButton) {
                        Task { await send() }
                    }
                    .disabled(isSending || store.isSaving || !SupportStore.validates(draft: draft))
                    .accessibilityIdentifier("support.create.send")
                }
            }
            .interactiveDismissDisabled(isSending)
        }
        .onAppear { store.clearActionFailure() }
        .newRetryDraft("supportrequest_create")
    }

    /// Creates the request, then gives the access. A grant that fails does not undo the request:
    /// the request opens and shows the failure and the button to give access.
    private func send() async {
        guard !isSending else { return }
        isSending = true
        defer { isSending = false }
        guard await store.create(draft) else { return }
        if givesAccess, let access, let requestID = store.detail?.request.id {
            await access.grant(
                hours: SupportAccessStore.requestHours,
                requestID: requestID,
                passkeyCheck: { try await ceremonies.assertPasskey($0) }
            )
        }
        onCreated()
        dismiss()
    }
}
