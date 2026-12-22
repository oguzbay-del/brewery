import SwiftUI

/// E61 (`pane-bk`) on the iPad: `NotificationInboxView` with the live notification service.
///
/// The service is the iPhone one (`LivePhoneE61Service`: `notification_list` and
/// `notification_action`), so both devices show the same rows. An action loads the list again.
/// The server checks the recipient and the permission.
struct IPadNotificationInboxRoute: View {
    let service: any PhoneNotificationsLoading

    @State private var items: [PhoneNotificationItem] = []
    @State private var historySelected = false
    @State private var coordinator = PhoneActionCoordinator()
    @State private var loadFailed = false

    var body: some View {
        NotificationInboxView(
            text: Self.text(loadFailed: loadFailed),
            items: items,
            historySelected: $historySelected,
            coordinator: coordinator,
            errorText: { _ in PhoneMoreText.text("error") },
            perform: { @MainActor id, action in
                try await service.perform(notificationID: id, action: action)
                await load()
            }
        )
        .task(id: historySelected) { await load() }
        .refreshable { await load() }
    }

    /// The screen text. The empty state shows the error text when the list did not load.
    static func text(loadFailed: Bool, locale: KatalogLocale = .device) -> PhoneNotificationsText {
        PhoneNotificationsText(
            title: PhoneMoreText.title(.e61, locale: locale),
            activeTab: PhoneMoreText.text("notifications_active", locale: locale),
            historyTab: PhoneMoreText.text("notifications_history", locale: locale),
            emptyMessage: PhoneMoreText.text(loadFailed ? "error" : "empty_e61", locale: locale),
            errorTitle: PhoneMoreText.text("error", locale: locale)
        )
    }

    private func load() async {
        do {
            items = try await service.items(history: historySelected)
            loadFailed = false
        } catch is CancellationError {
            return
        } catch {
            items = []
            loadFailed = true
        }
    }
}
