import SwiftUI

struct IPadE41InvitationView: View {
    @State private var store: IPadE41InvitationStore
    @State private var email = ""
    @State private var selectedRoleID: String?
    @State private var showsInvalidEmail = false

    init(service: any IPadE41InvitationService) {
        _store = State(initialValue: IPadE41InvitationStore(service: service))
    }

    var body: some View {
        content
            .navigationTitle(UiText.text("invitation.title"))
            .navigationBarTitleDisplayMode(.inline)
            .task { await store.load() }
        .newRetryDraft("invitations_create")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            StateView(kind: .loading, title: UiText.text("invitation.loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: UiText.text("invitation.no_invitations"),
                message: UiText.text("invitation.empty_roles"),
                actionTitle: UiText.text("invitation.retry")
            ) {
                Task { await store.reload() }
            }
        case let .ready(snapshot):
            readyView(snapshot)
        case .permission:
            StateView(
                kind: .permission,
                title: UiText.text("invitation.denied"),
                message: UiText.text("invitation.step_up")
            )
        case .failed:
            StateView(
                kind: .error,
                title: UiText.text("invitation.load_error"),
                message: UiText.text("invitation.error"),
                actionTitle: UiText.text("invitation.retry")
            ) {
                Task { await store.reload() }
            }
        }
    }

    private func readyView(_ snapshot: IPadE41InvitationSnapshot) -> some View {
        ResponsivePage {
            VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                if let notice = store.notice {
                    Label(noticeTitle(notice), systemImage: "checkmark.circle")
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label)
                        .fixedSize(horizontal: false, vertical: true)
                        .padding(DemlemeMetric.space3)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(
                            DemlemeColor.card,
                            in: RoundedRectangle(
                                cornerRadius: DemlemeMetric.radiusMd,
                                style: .continuous
                            )
                        )
                        .accessibilityIdentifier("ipad.e41.notice")
                }

                inviteForm(snapshot.roles)
                pendingSection(snapshot.invitations)
            }
        }
    }

    @ViewBuilder
    private func inviteForm(_ roles: [IPadE41Role]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            TextField(UiText.text("invitation.email"), text: $email)
                .textFieldStyle(.roundedBorder)
                .textContentType(.emailAddress)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityIdentifier("ipad.e41.email")

            if roles.isEmpty {
                Text(UiText.text("invitation.empty_roles"))
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Picker(UiText.text("invitation.role"), selection: roleSelection) {
                    ForEach(roles) { role in
                        Text(role.name).tag(Optional(role.id))
                    }
                }
                .pickerStyle(.menu)
                .accessibilityIdentifier("ipad.e41.role")
            }

            if showsInvalidEmail {
                Text(UiText.text("invitation.invalid_email"))
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Button {
                send()
            } label: {
                Text(
                    store.isSending
                        ? UiText.text("invitation.sending")
                        : UiText.text("invitation.send")
                )
                .fixedSize(horizontal: false, vertical: true)
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(!canSend(roles))
            .accessibilityIdentifier("ipad.e41.send")
        }
    }

    @ViewBuilder
    private func pendingSection(_ invitations: [IPadE41Invitation]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(UiText.text("invitation.pending_title"))
                .font(.title2.bold())
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)

            if invitations.isEmpty {
                StateView(kind: .empty, title: UiText.text("invitation.no_invitations"))
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                AdaptiveCardGrid {
                    ForEach(invitations) { invitation in
                        invitationCard(invitation)
                    }
                }
            }
        }
    }

    private func invitationCard(_ invitation: IPadE41Invitation) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(invitationLine(invitation))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            LabeledContent(UiText.text("invitation.role")) {
                Text(roleName(invitation))
                    .multilineTextAlignment(.trailing)
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
            }
            LabeledContent(UiText.text("invitation.scope")) {
                Text(scopeLabel(invitation.scopeKind))
                    .multilineTextAlignment(.trailing)
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Button {
                Task { await store.revoke(invitation) }
            } label: {
                Text(
                    store.revokingID == invitation.id
                        ? UiText.text("invitation.revoking")
                        : UiText.text("invitation.revoke")
                )
                .fixedSize(horizontal: false, vertical: true)
            }
            .buttonStyle(.gristoraSecondary)
            .disabled(store.revokingID != nil)
            .accessibilityIdentifier("ipad.e41.revoke.\(invitation.id)")
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, minHeight: DemlemeMetric.tapMin, alignment: .topLeading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("ipad.e41.invitation.\(invitation.id)")
    }

    private var roleSelection: Binding<String?> {
        Binding(
            get: { selectedRoleID ?? store.roles.first?.id },
            set: { selectedRoleID = $0 }
        )
    }

    private func canSend(_ roles: [IPadE41Role]) -> Bool {
        guard !store.isSending, !roles.isEmpty else { return false }
        return roleSelection.wrappedValue != nil && isEmailValid(email)
    }

    private func send() {
        guard !store.roles.isEmpty, let roleID = roleSelection.wrappedValue else {
            showsInvalidEmail = true
            return
        }
        guard isEmailValid(email) else {
            showsInvalidEmail = true
            return
        }
        showsInvalidEmail = false
        let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
        Task {
            let sent = await store.send(email: address, roleID: roleID)
            if sent {
                email = ""
            }
        }
    }

    private func isEmailValid(_ value: String) -> Bool {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let at = trimmed.firstIndex(of: "@"), at != trimmed.startIndex else {
            return false
        }
        let rest = trimmed[trimmed.index(after: at)...]
        return rest.contains(".") && rest.first != "." && rest.last != "."
    }

    private func noticeTitle(_ notice: IPadE41InvitationNotice) -> String {
        switch notice {
        case let .sent(emailSent):
            return emailSent
                ? UiText.text("invitation.sent")
                : UiText.text("invitation.sent_no_mail")
        case .revoked:
            return UiText.text("invitation.revoked")
        }
    }

    private func roleName(_ invitation: IPadE41Invitation) -> String {
        invitation.roleName ?? invitation.roleID
    }

    private func scopeLabel(_ kind: String?) -> String {
        guard let kind, !kind.isEmpty else {
            return UiText.text("invitation.workspace_scope")
        }
        return kind
    }

    private func invitationLine(_ invitation: IPadE41Invitation) -> String {
        let role = roleName(invitation)
        guard let expiresAt = invitation.expiresAt else { return role }
        let template = UiText.text("invitation.invitation")
        return template
            .replacingOccurrences(of: "{role}", with: role)
            .replacingOccurrences(of: "{expires}", with: displayDate(expiresAt))
    }

    private func displayDate(_ raw: String) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        var date = formatter.date(from: raw)
        if date == nil {
            formatter.formatOptions = [.withInternetDateTime]
            date = formatter.date(from: raw)
        }
        guard let date else { return raw }
        return date.formatted(date: .abbreviated, time: .omitted)
    }
}
