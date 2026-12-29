import Foundation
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
                // The list row grows with the title. A fixed row height clips the text
                // at the accessibility Dynamic Type sizes.
                PhoneStateView(
                    content: PhoneStateContent(kind: .empty, title: text.emptyMessage),
                    action: nil
                )
                .fixedSize(horizontal: false, vertical: true)
                .listRowBackground(Color.clear)
                .listRowSeparator(.hidden)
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
                VStack(spacing: DemlemeMetric.space2) {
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
            // The full width of the row: the text has room to grow and wrap (Dynamic Type).
            HStack(spacing: DemlemeMetric.space2) {
                if coordinator.pendingActionID == actionID {
                    ProgressView(UiText.text("daily.loading"))
                        .controlSize(.small)
                } else {
                    if let image = action.systemImage {
                        Image(systemName: image)
                            .accessibilityHidden(true)
                    }
                    Text(action.title)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.gristoraSecondary)
        .disabled(coordinator.pendingActionID != nil)
        .accessibilityIdentifier("phone.notification.\(item.id).action.\(action.id)")
    }
}

// MARK: - Personal notification preferences (E57)

/// Personal notification settings of the caller in one workspace (E57).
///
/// The fields are the ones of `notificationpreference_get` and
/// `notificationpreference_put` (`Preferences` and `PreferencesBody`). Team-level
/// rule settings stay on iPad and web; this contract has no field for them.
struct PhoneNotificationPreferences: Codable, Sendable, Equatable {
    var timeZone: String
    var pushEnabled: Bool
    var emailEnabled: Bool
    var dailySummary: Bool
    var summaryTime: String
    var quietStart: String?
    var quietEnd: String?

    enum CodingKeys: String, CodingKey {
        case timeZone = "timezone"
        case pushEnabled = "push_enabled"
        case emailEnabled = "email_enabled"
        case dailySummary = "daily_summary"
        case summaryTime = "summary_time"
        case quietStart = "quiet_start"
        case quietEnd = "quiet_end"
    }

    /// A value to show before the first read; the editor never saves it.
    static func placeholder(
        timeZone: String = TimeZone.current.identifier
    ) -> PhoneNotificationPreferences {
        PhoneNotificationPreferences(
            timeZone: timeZone,
            pushEnabled: true,
            emailEnabled: true,
            dailySummary: false,
            summaryTime: "08:00",
            quietStart: nil,
            quietEnd: nil
        )
    }

    /// Both times are absent, so the save must remove the stored quiet hours.
    var clearsQuietHours: Bool {
        quietStart == nil && quietEnd == nil
    }

    /// One of the two times is absent; the contract needs both or none.
    var hasHalfQuietHours: Bool {
        (quietStart == nil) != (quietEnd == nil)
    }
}

/// Body of `notificationpreference_put` (`PreferencesBody`).
///
/// An absent key keeps the stored value, so the editor sends the full set. The
/// quiet hours go as two times, or as `clear_quiet_hours` when they are removed.
struct PhoneNotificationPreferencesBody: Encodable, Sendable, Equatable {
    let timeZone: String
    let pushEnabled: Bool
    let emailEnabled: Bool
    let dailySummary: Bool
    let summaryTime: String
    let quietStart: String?
    let quietEnd: String?
    let clearQuietHours: Bool?

    init(preferences: PhoneNotificationPreferences, clearQuietHours: Bool = false) {
        timeZone = preferences.timeZone
        pushEnabled = preferences.pushEnabled
        emailEnabled = preferences.emailEnabled
        dailySummary = preferences.dailySummary
        summaryTime = preferences.summaryTime
        if clearQuietHours {
            quietStart = nil
            quietEnd = nil
            self.clearQuietHours = true
        } else {
            quietStart = preferences.quietStart
            quietEnd = preferences.quietEnd
            self.clearQuietHours = nil
        }
    }

    enum CodingKeys: String, CodingKey {
        case timeZone = "timezone"
        case pushEnabled = "push_enabled"
        case emailEnabled = "email_enabled"
        case dailySummary = "daily_summary"
        case summaryTime = "summary_time"
        case quietStart = "quiet_start"
        case quietEnd = "quiet_end"
        case clearQuietHours = "clear_quiet_hours"
    }

    /// The JSON body of the save request.
    func jsonBody() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return try encoder.encode(self)
    }
}

/// Texts of E57. `PhoneSettingsView` builds them from the iOS text catalog.
struct PhoneNotificationPreferencesText: Sendable {
    let title: String
    let push: String
    let email: String
    let dailySummary: String
    let summaryTime: String
    let quietStart: String
    let quietEnd: String
    let quietHoursHint: String
    let save: String
    let saved: String
    let errorTitle: String

    static var catalog: PhoneNotificationPreferencesText {
        PhoneNotificationPreferencesText(
            title: UiText.text("notifications.preferences_title"),
            push: UiText.text("notifications.preferences_push"),
            email: UiText.text("notifications.preferences_email"),
            dailySummary: UiText.text("notifications.preferences_daily_summary"),
            summaryTime: UiText.text("notifications.preferences_summary_time"),
            quietStart: UiText.text("notifications.preferences_quiet_start"),
            quietEnd: UiText.text("notifications.preferences_quiet_end"),
            quietHoursHint: UiText.text("notifications.preferences_quiet_hours_hint"),
            save: UiText.text("notifications.preferences_save"),
            saved: UiText.text("notifications.preferences_saved"),
            errorTitle: UiText.text("notifications.preferences_error_title")
        )
    }
}

/// E57 editor. `PhoneSettingsView` shows it inside its own form, so the phone keeps
/// one settings screen. The first read is `notificationpreference_get` and the save
/// is `notificationpreference_put`; the app passes both operations.
struct PhoneNotificationPreferencesEditor: View {
    let text: PhoneNotificationPreferencesText
    let errorText: (any Error) -> String
    let load: () async throws -> PhoneNotificationPreferences
    let save: (PhoneNotificationPreferencesBody) async throws -> Void

    @State private var preferences = PhoneNotificationPreferences.placeholder()
    @State private var isLoaded = false
    @State private var isSaving = false
    @State private var didSave = false
    @State private var errorMessage: String?

    var body: some View {
        Section {
            if let errorMessage {
                Callout(tone: .error, title: text.errorTitle, message: errorMessage)
                    .accessibilityIdentifier("phone.notifications.preferences.error")
            }

            if isLoaded {
                Toggle(text.push, isOn: $preferences.pushEnabled)
                    .accessibilityIdentifier("phone.notifications.preferences.push")
                Toggle(text.email, isOn: $preferences.emailEnabled)
                    .accessibilityIdentifier("phone.notifications.preferences.email")
                Toggle(text.dailySummary, isOn: $preferences.dailySummary)
                    .accessibilityIdentifier("phone.notifications.preferences.daily_summary")
                TextField(text.summaryTime, text: $preferences.summaryTime)
                    .keyboardType(.numbersAndPunctuation)
                    .accessibilityIdentifier("phone.notifications.preferences.summary_time")
                TextField(text.quietStart, text: quietStart)
                    .keyboardType(.numbersAndPunctuation)
                    .accessibilityIdentifier("phone.notifications.preferences.quiet_start")
                TextField(text.quietEnd, text: quietEnd)
                    .keyboardType(.numbersAndPunctuation)
                    .accessibilityIdentifier("phone.notifications.preferences.quiet_end")

                Button {
                    Task { await savePreferences() }
                } label: {
                    Label(
                        text.save,
                        systemImage: didSave ? "checkmark.circle" : "square.and.arrow.down"
                    )
                }
                .disabled(isSaving)
                .accessibilityIdentifier("phone.notifications.preferences.save")

                if didSave {
                    Text(text.saved)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("phone.notifications.preferences.saved")
                }
            } else if errorMessage == nil {
                ProgressView(UiText.text("daily.loading"))
                    .accessibilityIdentifier("phone.notifications.preferences.loading")
            } else {
                Button(UiText.text("ipad_route.retry")) {
                    Task { await loadOnce() }
                }
                .frame(minHeight: 44)
                .accessibilityIdentifier("phone.notifications.preferences.retry")
            }
        } header: {
            Text(text.title)
        } footer: {
            Text(text.quietHoursHint)
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .task { await loadOnce() }
    }

    private var quietStart: Binding<String> {
        Binding {
            preferences.quietStart ?? ""
        } set: { newValue in
            preferences.quietStart = Self.time(from: newValue)
        }
    }

    private var quietEnd: Binding<String> {
        Binding {
            preferences.quietEnd ?? ""
        } set: { newValue in
            preferences.quietEnd = Self.time(from: newValue)
        }
    }

    private func loadOnce() async {
        guard !isLoaded else { return }
        do {
            preferences = try await load()
            isLoaded = true
            errorMessage = nil
        } catch {
            errorMessage = errorText(error)
        }
    }

    private func savePreferences() async {
        guard isLoaded, !isSaving else { return }
        guard !preferences.hasHalfQuietHours else {
            errorMessage = text.quietHoursHint
            return
        }
        isSaving = true
        didSave = false
        defer { isSaving = false }
        do {
            let body = PhoneNotificationPreferencesBody(
                preferences: preferences,
                clearQuietHours: preferences.clearsQuietHours
            )
            try await save(body)
            didSave = true
            errorMessage = nil
        } catch {
            errorMessage = errorText(error)
        }
    }

    private static func time(from text: String) -> String? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }
}
