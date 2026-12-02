import SwiftUI

struct PhoneNotificationAction: Identifiable, Sendable {
    let id: String
    let title: String
    let systemImage: String?
    let role: PhoneActionRole
}

struct PhoneNotificationItem: Identifiable, Sendable {
    let id: String
    let title: String
    let subtitle: String
    let systemImage: String
    let isUnread: Bool
    let actions: [PhoneNotificationAction]
}

struct PhoneNotificationsText: Sendable {
    let title: String
    let activeTab: String
    let historyTab: String
    let emptyMessage: String
    let errorTitle: String
}

/// Compact E61 adapter. The shared notification feature owns API state and permissions;
/// this view only presents the rows and sends an explicit item/action pair.
struct PhoneNotificationsView: View {
    let text: PhoneNotificationsText
    let items: [PhoneNotificationItem]
    @Binding var historySelected: Bool
    let coordinator: PhoneActionCoordinator
    let errorText: (any Error) -> String
    let perform: (String, String) async throws -> Void

    var body: some View {
        List {
            Picker(text.title, selection: $historySelected) {
                Text(text.activeTab).tag(false)
                Text(text.historyTab).tag(true)
            }
            .pickerStyle(.segmented)
            .listRowBackground(Color.clear)

            if let error = coordinator.errorMessage {
                Section {
                    Callout(tone: .error, title: text.errorTitle, message: error)
                        .accessibilityIdentifier("phone.notifications.error")
                }
            }

            if items.isEmpty {
                ContentUnavailableView(text.emptyMessage, systemImage: "bell.slash")
            } else {
                Section {
                    ForEach(items) { item in
                        row(item)
                    }
                }
            }
        }
        .navigationTitle(text.title)
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("screen.e61")
    }

    private func row(_ item: PhoneNotificationItem) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .top, spacing: DemlemeMetric.space3) {
                Image(systemName: item.systemImage)
                    .foregroundStyle(item.isUnread ? DemlemeColor.tint : DemlemeColor.label2)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(item.title)
                        .font(item.isUnread ? .headline : .body)
                    Text(item.subtitle)
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }

            if !item.actions.isEmpty {
                HStack(spacing: DemlemeMetric.space2) {
                    ForEach(item.actions) { action in
                        actionButton(item: item, action: action)
                    }
                }
            }
        }
        .padding(.vertical, DemlemeMetric.space1)
        .accessibilityIdentifier("phone.notification.\(item.id)")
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
        .accessibilityIdentifier("phone.notification.\(item.id).action.\(action.id)")
    }
}
