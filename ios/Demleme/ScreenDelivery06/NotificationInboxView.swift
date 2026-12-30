import SwiftUI

/// Visible state rules of the E61 notification inbox.
///
/// The shared notification feature owns the API state and the permissions. The screen shows the
/// server rows and the coordinator error only. A mark-read call sends an explicit item/action
/// pair through the `perform` closure of the view.
struct NotificationInboxState: Sendable {
    /// Action key that marks a notification read. The contract (`ActionBody`) accepts
    /// `approve`, `postpone` and `ignore`; the server stores `approve` as `acknowledged`.
    static let markReadAction = "approve"

    let items: [PhoneNotificationItem]
    let errorMessage: String?
    let pendingActionID: String?

    /// The screen shows the empty state when the server returns no row.
    var showsEmpty: Bool { items.isEmpty }

    /// The screen shows the error callout when the coordinator has an error message.
    var showsError: Bool { errorMessage != nil }

    /// An unread row sends a mark-read call only when no action is pending.
    func canMarkRead(_ item: PhoneNotificationItem) -> Bool {
        item.isUnread && pendingActionID == nil
    }

    /// Pending key of the mark-read call of an item (`PhoneActionCoordinator` uses it).
    static func markReadCallID(for itemID: String) -> String {
        "\(itemID):\(markReadAction)"
    }

    /// Spoken name of the icon-only mark-read button.
    static func markReadLabel(locale: KatalogLocale = .device) -> String {
        UiText.text("notifications.mark_read", locale: locale)
    }
}

/// E61 iPad adapter for the notification inbox.
///
/// The shared notification feature (`ios/Demleme/Phone/PhoneNotificationsView.swift`)
/// owns the API state, the permissions and the action calls. This view only
/// presents the rows in an adaptive layout and sends an explicit item/action
/// pair to the caller. The view shows server values only.
struct NotificationInboxView: View {
    let text: PhoneNotificationsText
    let items: [PhoneNotificationItem]
    @Binding var historySelected: Bool
    let coordinator: PhoneActionCoordinator
    let errorText: (any Error) -> String
    let perform: (String, String) async throws -> Void

    @State private var selectedID: String?
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    private var viewport: DeliveryViewport {
        DeliveryViewport(horizontalSizeClass: horizontalSizeClass)
    }

    private var state: NotificationInboxState {
        NotificationInboxState(
            items: items,
            errorMessage: coordinator.errorMessage,
            pendingActionID: coordinator.pendingActionID
        )
    }

    private var selectedItem: PhoneNotificationItem? {
        if let id = selectedID,
           let item = items.first(where: { $0.id == id }) {
            return item
        }
        return items.first
    }

    var body: some View {
        VStack(spacing: 0) {
            filterBar
            Divider()
            if state.showsError, let error = state.errorMessage {
                Callout(tone: .error, title: text.errorTitle, message: error)
                    .padding(DemlemeMetric.space3)
                    .accessibilityIdentifier("ipad.notifications.error")
            }
            content
        }
        .background(DemlemeColor.bg)
        .navigationTitle(text.title)
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("screen.e61")
    }

    private var filterBar: some View {
        Picker(text.title, selection: $historySelected) {
            Text(text.activeTab).tag(false)
            Text(text.historyTab).tag(true)
        }
        .pickerStyle(.segmented)
        .labelsHidden()
        .frame(maxWidth: DemlemeMetric.contentMax)
        .padding(.horizontal, DemlemeMetric.space4)
        .padding(.vertical, DemlemeMetric.space3)
        .frame(maxWidth: .infinity)
        .accessibilityIdentifier("ipad.notifications.filter")
    }

    @ViewBuilder private var content: some View {
        if state.showsEmpty {
            ContentUnavailableView(text.emptyMessage, systemImage: "bell.slash")
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("ipad.notifications.empty")
        } else if viewport == .compact {
            list
        } else {
            HStack(alignment: .top, spacing: 0) {
                list
                    .frame(minWidth: 300, idealWidth: 340, maxWidth: 380, maxHeight: .infinity, alignment: .top)
                Divider()
                detail
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        }
    }

    private var list: some View {
        ScrollView {
            LazyVStack(spacing: DemlemeMetric.space2) {
                ForEach(items) { item in
                    row(item)
                }
            }
            .padding(DemlemeMetric.space3)
        }
        .accessibilityIdentifier("ipad.notifications.list")
    }

    @ViewBuilder private var detail: some View {
        if let item = selectedItem {
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    HStack(alignment: .top, spacing: DemlemeMetric.space3) {
                        Image(systemName: item.systemImage)
                            .font(.title2)
                            .foregroundStyle(item.isUnread ? DemlemeColor.tint : DemlemeColor.label2)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(item.title)
                                .font(.title3.weight(.semibold))
                                .foregroundStyle(DemlemeColor.label)
                                .fixedSize(horizontal: false, vertical: true)
                            Text(item.subtitle)
                                .font(.body)
                                .foregroundStyle(DemlemeColor.label2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }

                    if state.canMarkRead(item) {
                        markReadButton(
                            item,
                            identifier: "ipad.notification.detail.\(item.id).mark_read"
                        )
                    }

                    if !item.actions.isEmpty {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                            ForEach(item.actions) { action in
                                actionButton(item: item, action: action)
                            }
                        }
                    }
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .accessibilityIdentifier("ipad.notification.detail.\(item.id)")
        }
    }

    private func actionButton(
        item: PhoneNotificationItem,
        action: PhoneNotificationAction
    ) -> some View {
        let actionID = "\(item.id):\(action.id)"
        return Button(role: action.role == .destructive ? .destructive : nil) {
            Task {
                await coordinator.run(
                    id: actionID,
                    errorText: errorText
                ) {
                    try await perform(item.id, action.id)
                }
            }
        } label: {
            if coordinator.pendingActionID == actionID {
                ProgressView(UiText.text("daily.loading"))
                    .controlSize(.small)
            } else if let image = action.systemImage {
                Label(action.title, systemImage: image)
            } else {
                Text(action.title)
            }
        }
        .buttonStyle(.gristoraSecondary)
        .disabled(coordinator.pendingActionID != nil)
        .accessibilityIdentifier("ipad.notification.\(item.id).action.\(action.id)")
    }
}

// MARK: - Rows and mark read (E61)

extension NotificationInboxView {
    private func row(_ item: PhoneNotificationItem) -> some View {
        let isSelected = item.id == selectedItem?.id
        return HStack(alignment: .center, spacing: DemlemeMetric.space2) {
            Button {
                selectedID = item.id
            } label: {
                rowLabel(item)
            }
            .buttonStyle(.plain)
            .accessibilityIdentifier("ipad.notification.\(item.id)")
            .accessibilityAddTraits(isSelected ? [.isSelected] : [])

            if state.canMarkRead(item) {
                markReadButton(item, identifier: "ipad.notification.\(item.id).mark_read")
            }
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                .fill(isSelected ? DemlemeColor.tint.opacity(0.12) : DemlemeColor.card)
        )
    }

    private func rowLabel(_ item: PhoneNotificationItem) -> some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            Image(systemName: item.systemImage)
                .foregroundStyle(item.isUnread ? DemlemeColor.tint : DemlemeColor.label2)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(item.title)
                    .font(item.isUnread ? .headline : .body)
                    .foregroundStyle(DemlemeColor.label)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Text(item.subtitle)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .multilineTextAlignment(.leading)
                    .lineLimit(2)
            }
            Spacer(minLength: 0)
            if item.isUnread {
                Circle()
                    .fill(DemlemeColor.tint)
                    .frame(width: 8, height: 8)
                    .accessibilityHidden(true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    private func markReadButton(
        _ item: PhoneNotificationItem,
        identifier: String
    ) -> some View {
        let callID = NotificationInboxState.markReadCallID(for: item.id)
        return Button {
            Task {
                await coordinator.run(
                    id: callID,
                    errorText: errorText
                ) {
                    try await perform(item.id, NotificationInboxState.markReadAction)
                }
            }
        } label: {
            if coordinator.pendingActionID == callID {
                ProgressView(UiText.text("daily.loading"))
                    .controlSize(.small)
            } else {
                Image(systemName: "envelope.open")
            }
        }
        .buttonStyle(.gristoraSecondary)
        .disabled(coordinator.pendingActionID != nil)
        .accessibilityLabel(NotificationInboxState.markReadLabel())
        .accessibilityIdentifier(identifier)
    }
}
