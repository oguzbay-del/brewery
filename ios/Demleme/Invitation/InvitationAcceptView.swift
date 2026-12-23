import Foundation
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
    let loading: String
    let expiredTitle: String
    let expiredMessage: String
    let expires: String

    // Shared-device PIN step text. Catalog binding is tracked in #849.
    var pinLabel: String = ""
    var pinHint: String = ""
}

/// E64 pane-dk. Invitation metadata, signed-in authentication, shared-device PIN
/// and deep-link routing remain with the shared app integration owner.
struct InvitationAcceptView: View {
    let store: InvitationStore
    let token: String
    let text: InvitationAcceptText

    @State private var pin = ""

    private var trimmedToken: String {
        token.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    var body: some View {
        ScrollView {
            VStack(spacing: DemlemeMetric.space4) {
                card
            }
            .frame(maxWidth: .infinity)
            .padding(DemlemeMetric.space5)
        }
        .background(DemlemeColor.bg)
        .navigationTitle(text.title)
        .accessibilityIdentifier("screen.e64")
        .task(id: trimmedToken) { await store.loadPreview(token: trimmedToken) }
    }

    private var card: some View {
        VStack(spacing: DemlemeMetric.space4) {
            Text(text.prompt)
                .multilineTextAlignment(.center)
                .foregroundStyle(DemlemeColor.label2)
                .frame(maxWidth: .infinity)

            content
        }
        .padding(DemlemeMetric.space5)
        .frame(maxWidth: 560)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }

    @ViewBuilder
    private var content: some View {
        if let acceptance = store.acceptance {
            acceptedContent(acceptance)
        } else if store.isExpired {
            Callout(tone: .warning, title: text.expiredTitle, message: text.expiredMessage)
                .accessibilityIdentifier("invitation.expired")
        } else if let failure = store.failure {
            failureContent(failure) { _ = await store.accept(token: trimmedToken) }
        } else if let failure = store.previewFailure {
            failureContent(failure) { await store.loadPreview(token: trimmedToken) }
        } else if store.isLoadingPreview {
            ProgressView(text.loading)
                .accessibilityIdentifier("invitation.loading")
        } else {
            if let details = store.details {
                previewContent(details)
            }
            acceptButton
        }
    }

    private func previewContent(_ details: InvitationDetails) -> some View {
        GroupBox {
            LabeledContent(text.workspace, value: details.workspaceName)
            LabeledContent(text.role, value: details.roleName)
            LabeledContent(
                text.expires,
                value: details.expiresAt.formatted(date: .abbreviated, time: .shortened)
            )
        }
        .accessibilityIdentifier("invitation.preview")
    }

    private func acceptedContent(_ acceptance: InvitationAcceptance) -> some View {
        VStack(spacing: DemlemeMetric.space4) {
            Callout(tone: .success, title: text.accepted)
                .accessibilityIdentifier("invitation.accepted")
            GroupBox {
                LabeledContent(text.workspace, value: acceptance.workspaceID.uuidString)
                LabeledContent(text.member, value: acceptance.memberID.uuidString)
                LabeledContent(text.role, value: acceptance.roleID.uuidString)
            }
            pinStep
        }
    }

    private func failureContent(
        _ failure: AccountAccessFailure,
        retry: @escaping @MainActor () async -> Void
    ) -> some View {
        let value = text.failure(failure)
        return Callout(
            tone: .error,
            title: value.title,
            message: value.message,
            action: CalloutAction(title: text.retry) {
                Task { await retry() }
            }
        )
        .accessibilityIdentifier("invitation.error")
    }

    private var acceptButton: some View {
        Button(text.accept) {
            Task { await store.accept(token: trimmedToken) }
        }
        .buttonStyle(.gristoraPrimary)
        .disabled(store.isAccepting || trimmedToken.isEmpty)
        .accessibilityIdentifier("invitation.accept")
    }

    // Shared-device PIN step. This field is view state only: the view must not
    // call shareddevices_switch or shareddevices_pinset.
    private var pinStep: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            if !text.pinLabel.isEmpty {
                Text(text.pinLabel)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
            }
            SecureField(text.pinLabel, text: $pin)
                .textContentType(.password)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .padding(DemlemeMetric.space3)
                .background(
                    DemlemeColor.fill,
                    in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                )
                .accessibilityIdentifier("invitation.pin")
            if !text.pinHint.isEmpty {
                Text(text.pinHint)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

#if DEBUG
private struct PreviewInvitationService: InvitationService {
    let shouldFail: Bool

    func preview(token _: String) async throws -> InvitationDetails {
        InvitationDetails(
            workspaceName: "Gristora",
            roleName: "Brewer",
            expiresAt: Date(timeIntervalSinceNow: 86_400),
            status: "pending"
        )
    }

    func accept(token _: String) async throws -> InvitationAcceptance {
        if shouldFail {
            throw InvitationServiceError.unreadableResponse
        }
        return InvitationAcceptance(
            workspaceID: UUID(),
            memberID: UUID(),
            roleID: UUID(),
            scopeKind: nil,
            scopeID: nil
        )
    }
}

private struct InvitationPreview: View {
    @State private var store: InvitationStore
    let text: InvitationAcceptText
    let autoAccept: Bool

    init(text: InvitationAcceptText, autoAccept: Bool) {
        self.text = text
        self.autoAccept = autoAccept
        let service = PreviewInvitationService(shouldFail: false)
        _store = State(initialValue: InvitationStore(service: service))
    }

    var body: some View {
        NavigationStack {
            InvitationAcceptView(store: store, token: "preview-token", text: text)
        }
        .task {
            if autoAccept {
                _ = await store.accept(token: "preview-token")
            }
        }
    }
}

extension InvitationAcceptText {
    // Preview-only text. The failure closure is never called by these previews.
    static let previewTR = InvitationAcceptText(
        title: "Daveti Kabul Et",
        prompt: "Bu çalışma alanına katılmak için daveti kabul edin.",
        accept: "Daveti Kabul Et",
        accepted: "Davet kabul edildi",
        workspace: "Çalışma alanı",
        member: "Üye",
        role: "Rol",
        retry: "Yeniden dene",
        failure: { _ in fatalError("Preview only.") },
        loading: "Davet yükleniyor",
        expiredTitle: "Bu davet geçerli değil ya da süresi doldu.",
        expiredMessage: "Sizi davet eden kişiden yeni bir davet isteyin.",
        expires: "Son geçerlilik",
        pinLabel: "Ortak cihaz PIN'i",
        pinHint: "Cihazı paylaşan kişiler için 4 haneli PIN girin."
    )

    static let previewEN = InvitationAcceptText(
        title: "Accept Invitation",
        prompt: "Accept the invitation to join this workspace.",
        accept: "Accept Invitation",
        accepted: "Invitation accepted",
        workspace: "Workspace",
        member: "Member",
        role: "Role",
        retry: "Retry",
        failure: { _ in fatalError("Preview only.") },
        loading: "Loading the invitation",
        expiredTitle: "This invitation is not valid or has expired.",
        expiredMessage: "Ask the person who invited you to send a new invitation.",
        expires: "Expires",
        pinLabel: "Shared device PIN",
        pinHint: "Enter a 4-digit PIN for people who share this device."
    )
}

#Preview("Light TR idle") {
    InvitationPreview(text: .previewTR, autoAccept: false)
        .preferredColorScheme(.light)
        .environment(\.locale, Locale(identifier: "tr"))
}

#Preview("Dark EN accepted") {
    InvitationPreview(text: .previewEN, autoAccept: true)
        .preferredColorScheme(.dark)
        .environment(\.locale, Locale(identifier: "en"))
}

#Preview("Largest type idle") {
    InvitationPreview(text: .previewTR, autoAccept: false)
        .preferredColorScheme(.light)
        .environment(\.dynamicTypeSize, .accessibility5)
}

#Preview("Largest type accepted") {
    InvitationPreview(text: .previewTR, autoAccept: true)
        .preferredColorScheme(.dark)
        .environment(\.dynamicTypeSize, .accessibility5)
}
#endif
