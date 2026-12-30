import SwiftUI

/// One support request: its messages, its status, the reply and the support access.
struct SupportRequestDetailView: View {
    let store: SupportStore
    let detail: SupportRequestDetail
    let text: SupportScreenText
    /// `nil` hides the access state (previews).
    var access: SupportAccessStore?

    @State private var reply = ""

    private var canReply: Bool {
        detail.request.status != "closed"
    }

    private var canResolve: Bool {
        ["open", "answered"].contains(detail.request.status)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                header
                if let access {
                    SupportRequestAccessView(store: access, request: detail.request, canGive: canReply)
                }
                if let failure = store.actionFailure {
                    failureCallout(failure)
                }
                ForEach(detail.messages) { message in
                    messageView(message)
                }
                if detail.request.status == "resolved" {
                    Callout(tone: .success, title: text.resolvedNote)
                        .accessibilityIdentifier("support.detail.resolved")
                }
                if canReply {
                    replyBox
                } else {
                    Callout(tone: .info, title: text.closedNote)
                        .accessibilityIdentifier("support.detail.closed")
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("#\(detail.request.publicNumber)")
        .toolbar {
            if canResolve {
                ToolbarItem(placement: .primaryAction) {
                    Button(text.resolveButton) {
                        Task { await store.resolve() }
                    }
                    .disabled(store.isSaving)
                    .accessibilityIdentifier("support.resolve")
                }
            }
        }
        .accessibilityIdentifier("support.detail")
        .background(DemlemeColor.bg.ignoresSafeArea())
        .newRetryDraft("supportmessage_create")
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text(detail.request.title)
                    .font(.title2.bold())
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                StatusBadge(
                    tone: SupportRequestRow.tone(for: detail.request.status),
                    label: text.status(detail.request.status),
                    systemImage: SupportRequestRow.symbol(for: detail.request.status)
                )
            }
            Text(text.subject(kind: detail.request.kind, topic: detail.request.topic))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
        .accessibilityElement(children: .combine)
    }

    private var replyBox: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(text.messageLabel)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(DemlemeColor.label)
            TextEditor(text: $reply)
                .frame(minHeight: 96)
                .scrollContentBackground(.hidden)
                .padding(DemlemeMetric.space2)
                .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
                .accessibilityLabel(text.replyPlaceholder)
                .accessibilityIdentifier("support.reply.body")
            Button(text.replyButton) {
                Task {
                    if await store.reply(body: reply) {
                        reply = ""
                    }
                }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(store.isSaving || reply.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            .accessibilityIdentifier("support.reply")
        }
    }

    private func messageView(_ message: SupportMessage) -> some View {
        HStack {
            if message.author == .staff { Spacer(minLength: DemlemeMetric.space6) }
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                Text(message.author == .customer ? text.customerAuthor : text.supportAuthor)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(message.author == .customer ? DemlemeColor.tint : DemlemeColor.label2)
                Text(message.retracted ? text.retracted : message.body)
                    .font(.body)
                    .foregroundStyle(message.retracted ? DemlemeColor.label2 : DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                Text(timeText(message))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            .padding(DemlemeMetric.space3)
            .frame(maxWidth: DemlemeMetric.formMax, alignment: .leading)
            .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
            if message.author == .customer { Spacer(minLength: DemlemeMetric.space6) }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("support.message.\(message.id.uuidString)")
    }

    private func timeText(_ message: SupportMessage) -> String {
        let time = message.createdAt.formatted(date: .abbreviated, time: .shortened)
        return message.editedAt == nil || message.retracted ? time : "\(time) · \(text.edited)"
    }

    private func failureCallout(_ failure: SupportFailure) -> some View {
        let value = text.failure(failure)
        return Callout(tone: .error, title: value.title, message: value.message)
            .accessibilityIdentifier("support.action.error")
    }
}

/// The access state of one request: the time limit of the open grant with its end, or a way to
/// give access. A user without the support permission sees nothing here.
private struct SupportRequestAccessView: View {
    let store: SupportAccessStore
    let request: SupportRequest
    /// False for a closed request.
    let canGive: Bool

    @State private var ceremonies = SystemSignInCeremonies()

    var body: some View {
        if case .failed(.forbidden) = store.phase {
            EmptyView()
        } else if case .failed = store.phase {
            // An open grant must not disappear when the history read fails.
            Callout(
                tone: .error,
                title: SupportAccessText.text(.failed),
                action: CalloutAction(title: SupportAccessText.text(.retry)) {
                    Task { await store.load() }
                }
            )
            .accessibilityIdentifier("support.detail.access.failed")
        } else if store.canGrant {
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                // The note goes when the grant ends.
                TimelineView(.periodic(from: .now, by: 30)) { context in
                    if let grant = store.activeGrant(at: context.date) {
                        Callout(
                            tone: .info,
                            title: SupportAccessText.text(.open),
                            message: SupportAccessText.until(grant.endsAt),
                            action: CalloutAction(title: SupportAccessText.text(.revoke)) {
                                Task { await store.revoke(id: grant.id, requestID: request.id) }
                            }
                        )
                        .accessibilityIdentifier("support.detail.access.open")
                    } else if canGive {
                        Button(SupportAccessText.text(.giveToRequest)) { give() }
                            .buttonStyle(.gristoraSecondary)
                            .accessibilityHint(SupportAccessText.text(.giveToRequestHint))
                            .accessibilityIdentifier("support.detail.access.give")
                    }
                }
                if let failure = store.actionFailure, store.failureRequestID == request.id {
                    Callout(tone: .error, title: SupportAccessText.failure(failure))
                    .accessibilityIdentifier("support.detail.access.error")
                }
            }
            .disabled(store.isSaving)
        }
    }

    private func give() {
        Task {
            await store.grant(
                hours: SupportAccessStore.requestHours,
                requestID: request.id,
                passkeyCheck: { try await ceremonies.assertPasskey($0) }
            )
        }
    }
}
