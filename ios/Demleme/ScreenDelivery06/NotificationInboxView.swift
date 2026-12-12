import SwiftUI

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
            if let error = coordinator.errorMessage {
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
        if items.isEmpty {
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

    private func row(_ item: PhoneNotificationItem) -> some View {
        let isSelected = item.id == selectedItem?.id
        return Button {
            selectedID = item.id
        } label: {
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
            .padding(DemlemeMetric.space3)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                    .fill(isSelected ? DemlemeColor.tint.opacity(0.12) : DemlemeColor.card)
            )
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("ipad.notification.\(item.id)")
        .accessibilityAddTraits(isSelected ? [.isSelected] : [])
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
                ProgressView()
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
