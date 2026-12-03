import SwiftUI

struct InvitationAcceptText: Sendable {
    let title: String
    let prompt: String
    let accept: String
    let accepted: String
    let workspace: String
    let member: String
    let role: String
    let retry: String
    let failure: @Sendable (AccountAccessFailure) -> SupportFailureText
}

/// E64 pane-dk. Invitation metadata, signed-in authentication, shared-device PIN
/// and deep-link routing remain with the shared app integration owner.
struct InvitationAcceptView: View {
    let store: InvitationStore
    let token: String
    let text: InvitationAcceptText

    var body: some View {
        VStack(spacing: DemlemeMetric.space4) {
            Text(text.prompt)
                .multilineTextAlignment(.center)
                .foregroundStyle(DemlemeColor.label2)
            if let acceptance = store.acceptance {
                Callout(tone: .success, title: text.accepted)
                    .accessibilityIdentifier("invitation.accepted")
                GroupBox {
                    LabeledContent(text.workspace, value: acceptance.workspaceID.uuidString)
                    LabeledContent(text.member, value: acceptance.memberID.uuidString)
                    LabeledContent(text.role, value: acceptance.roleID.uuidString)
                }
            } else if let failure = store.failure {
                let value = text.failure(failure)
                Callout(
                    tone: .error,
                    title: value.title,
                    message: value.message,
                    action: CalloutAction(title: text.retry) {
                        Task { await store.accept(token: token) }
                    }
                )
                .accessibilityIdentifier("invitation.error")
            } else {
                Button(text.accept) {
                    Task { await store.accept(token: token) }
                }
                .buttonStyle(.gristoraPrimary)
                .disabled(store.isAccepting || token.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityIdentifier("invitation.accept")
            }
        }
        .padding(DemlemeMetric.space5)
        .frame(maxWidth: 560)
        .navigationTitle(text.title)
        .accessibilityIdentifier("screen.e64")
    }
}
