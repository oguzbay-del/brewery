import Foundation
import SwiftUI
import UIKit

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

    // Shared-device PIN step. An empty label hides the step.
    var pinLabel: String = ""
    var pinHint: String = ""
    var pinSave: String = ""
    var pinInvalid: String = ""
    var pinSaved: String = ""
    var pinDenied: String = ""
    var pinError: String = ""
}

/// E64 pane-dk. `InvitationCover` opens it from the `/invite` link after the sign-in.
/// The shared-device PIN step shows after the accept when its text is set (iPad only).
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
        if store.acceptance != nil {
            acceptedContent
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

    private var acceptedContent: some View {
        VStack(spacing: DemlemeMetric.space4) {
            Callout(tone: .success, title: text.accepted)
                .accessibilityIdentifier("invitation.accepted")
            if let details = store.details {
                previewContent(details)
            }
            if !text.pinLabel.isEmpty {
                pinStep
            }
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

    /// The shared-device PIN step. The typed PIN stays in this view until the server saves it.
    private var pinStep: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(text.pinLabel)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            if !text.pinHint.isEmpty {
                Text(text.pinHint)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            SecureField(text.pinLabel, text: $pin)
                .keyboardType(.numberPad)
                .textContentType(.newPassword)
                .padding(DemlemeMetric.space3)
                .frame(minHeight: 44)
                .background(
                    DemlemeColor.fill,
                    in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                )
                .accessibilityIdentifier("invitation.pin")
            pinNotice
            Button(text.pinSave, action: savePin)
                .buttonStyle(.gristoraSecondary)
                .disabled(store.pinState == .saving || pin.isEmpty)
                .accessibilityIdentifier("invitation.pin_save")
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private var pinNotice: some View {
        switch store.pinState {
        case .idle: EmptyView()
        case .saving: ProgressView()
        case .saved: Callout(tone: .success, title: text.pinSaved)
        case .invalid: Callout(tone: .error, title: text.pinInvalid)
        case .denied: Callout(tone: .error, title: text.pinDenied)
        case .failed: Callout(tone: .error, title: text.pinError)
        }
    }

    private func savePin() {
        Task {
            await store.savePin(pin)
            if store.pinState == .saved { pin = "" }
        }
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

    func setPin(_: String, workspaceID _: UUID) async throws {}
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
        pinHint: "Ortak cihazda bu hesaba geçmek için altı haneli bir PIN belirle.",
        pinSave: "PIN kodunu kaydet"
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
        pinHint: "Set a six-digit PIN to switch to this account on a shared device.",
        pinSave: "Save PIN"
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
