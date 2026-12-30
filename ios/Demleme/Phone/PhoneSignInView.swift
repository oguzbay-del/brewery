import SwiftUI

struct PhoneProviderAction: Identifiable, Sendable {
    let id: String
    let title: String
    let systemImage: String
}

struct PhoneSignInText: Sendable {
    let title: String
    let explanation: String
    let emailTitle: String
    let emailPlaceholder: String
    let sendTitle: String
    let sentTitle: String
    let sentMessage: String
    let openMailTitle: String
    let resendTitle: String
}

/// Compact E62 adapter. The host owns the real Store/auth flow and supplies all
/// localized text. This view never stores a token or invents a provider.
struct PhoneSignInView: View {
    @Binding var email: String
    let text: PhoneSignInText
    let providers: [PhoneProviderAction]
    let linkWasSent: Bool
    let coordinator: PhoneActionCoordinator
    let errorText: (any Error) -> String
    let sendLink: (String) async throws -> Void
    let continueProvider: (String) async throws -> Void
    let openMail: () -> Void

    var body: some View {
        Form {
            Section {
                Text(text.explanation)
                    .foregroundStyle(DemlemeColor.label2)
            }

            Section {
                TextField(text.emailPlaceholder, text: $email)
                    .keyboardType(.emailAddress)
                    .textContentType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .accessibilityLabel(text.emailTitle)
                    .accessibilityIdentifier("phone.sign-in.email")

                Button {
                    run(id: "email-link") {
                        try await sendLink(email)
                    }
                } label: {
                    actionLabel(
                        title: linkWasSent ? text.resendTitle : text.sendTitle,
                        actionID: "email-link"
                    )
                }
                .disabled(
                    !PhoneInputPolicy.hasText(email) ||
                        coordinator.pendingActionID != nil
                )
                .buttonStyle(.gristoraPrimary)
                .accessibilityIdentifier("phone.sign-in.email.send")
            }

            if linkWasSent {
                Section {
                    Label(text.sentTitle, systemImage: "checkmark.circle.fill")
                        .foregroundStyle(DemlemeColor.green)
                    Text(text.sentMessage)
                        .foregroundStyle(DemlemeColor.label2)
                    Button(text.openMailTitle, action: openMail)
                        .buttonStyle(.gristoraSecondary)
                }
                .accessibilityIdentifier("phone.sign-in.email.sent")
            }

            if !providers.isEmpty {
                Section {
                    ForEach(providers) { provider in
                        Button {
                            run(id: "provider:\(provider.id)") {
                                try await continueProvider(provider.id)
                            }
                        } label: {
                            actionLabel(
                                title: provider.title,
                                actionID: "provider:\(provider.id)",
                                systemImage: provider.systemImage
                            )
                        }
                        .disabled(coordinator.pendingActionID != nil)
                        .buttonStyle(.gristoraSecondary)
                        .accessibilityIdentifier("phone.sign-in.provider.\(provider.id)")
                    }
                }
            }

            if let error = coordinator.errorMessage {
                Section {
                    Callout(tone: .error, title: text.title, message: error)
                        .accessibilityIdentifier("phone.sign-in.error")
                }
            }
        }
        .navigationTitle(text.title)
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("screen.e62")
    }

    private func run(id: String, operation: @escaping () async throws -> Void) {
        Task {
            await coordinator.run(id: id, errorText: errorText, operation: operation)
        }
    }

    @ViewBuilder
    private func actionLabel(
        title: String,
        actionID: String,
        systemImage: String? = nil
    ) -> some View {
        if coordinator.pendingActionID == actionID {
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity)
        } else if let systemImage {
            Label(title, systemImage: systemImage)
        } else {
            Text(title)
                .frame(maxWidth: .infinity)
        }
    }
}
