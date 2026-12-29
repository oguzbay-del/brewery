import SwiftUI

enum PhoneInvitationState: Sendable, Equatable {
    case ready
    case expired
}

struct PhoneInvitationText: Sendable {
    let workspaceName: String
    let roleName: String
    let invitationMessage: String
    let validForMessage: String
    let acceptTitle: String
    let expiredTitle: String
    let expiredMessage: String
    let requestNewTitle: String
}

/// Compact E64 adapter. The shared invitation/auth feature verifies the token,
/// accepts it and owns any common-device PIN step. The token never enters this view.
struct PhoneInvitationView: View {
    let state: PhoneInvitationState
    let text: PhoneInvitationText
    let coordinator: PhoneActionCoordinator
    let providers: [PhoneProviderAction]
    let accept: (String?) async throws -> Void
    let requestNew: () async throws -> Void
    let errorText: (any Error) -> String

    var body: some View {
        ScrollView {
            VStack(spacing: DemlemeMetric.space5) {
                Image(systemName: state == .ready ? "person.badge.plus" : "clock.badge.exclamationmark")
                    .font(.largeTitle)
                    .foregroundStyle(DemlemeColor.tint)
                    .accessibilityHidden(true)

                Text(state == .ready ? text.workspaceName : text.expiredTitle)
                    .font(.title2.bold())
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)

                Text(state == .ready ? text.invitationMessage : text.expiredMessage)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(DemlemeColor.label2)

                if state == .ready {
                    readyContent
                } else {
                    actionButton(
                        id: "request-new",
                        title: text.requestNewTitle,
                        operation: requestNew
                    )
                }

                if let error = coordinator.errorMessage {
                    Callout(tone: .error, title: text.acceptTitle, message: error)
                        .accessibilityIdentifier("phone.invitation.error")
                }
            }
            .padding(DemlemeMetric.space6)
            .frame(maxWidth: .infinity)
        }
        .navigationTitle(text.acceptTitle)
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("screen.e64")
    }

    @ViewBuilder
    private var readyContent: some View {
        VStack(spacing: DemlemeMetric.space3) {
            VStack(spacing: DemlemeMetric.space1) {
                Text(text.roleName)
                    .font(.headline)
                Text(text.validForMessage)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            .frame(maxWidth: .infinity)
            .padding(DemlemeMetric.space4)
            .background(DemlemeColor.card)
            .clipShape(RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))

            actionButton(
                id: "email",
                title: text.acceptTitle,
                operation: { try await accept(nil) }
            )

            ForEach(providers) { provider in
                actionButton(
                    id: "provider:\(provider.id)",
                    title: provider.title,
                    systemImage: provider.systemImage,
                    operation: { try await accept(provider.id) }
                )
            }
        }
    }

    private func actionButton(
        id: String,
        title: String,
        systemImage: String? = nil,
        operation: @escaping () async throws -> Void
    ) -> some View {
        Button {
            Task {
                await coordinator.run(id: id, errorText: errorText, operation: operation)
            }
        } label: {
            HStack {
                if coordinator.pendingActionID == id {
                    ProgressView(UiText.text("daily.loading"))
                } else if let systemImage {
                    Label(title, systemImage: systemImage)
                } else {
                    Text(title)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.gristoraPrimary)
        .disabled(coordinator.pendingActionID != nil)
        .accessibilityIdentifier("phone.invitation.action.\(id)")
    }
}
