import SwiftUI

/// The appearance choice of this device, for the iPhone and the iPad.
struct PhoneAppearanceModifier: ViewModifier {
    @AppStorage("phone.appearance") private var appearanceValue = PhoneAppearance.system.rawValue

    func body(content: Content) -> some View {
        content.preferredColorScheme(PhoneAppearance(storedValue: appearanceValue).preferredColorScheme)
    }
}

enum PhoneAppearance: String, CaseIterable, Identifiable {
    case system
    /// Set on the iPad only (E08).
    case light
    case dark

    var id: String { rawValue }

    init(storedValue: String) {
        self = Self(rawValue: storedValue) ?? .system
    }

    var preferredColorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }
}

/// Phone settings expose personal presentation controls only. Workspace settings stay on iPad.
///
/// E35 (`pane-sub`): the subscription section reads `subscription_get` and shows the values
/// of the server. It has no purchase control and it does not use StoreKit: the purchase flow
/// is a later task.
///
/// E57: the personal notification preferences (`notificationpreference_get` and
/// `notificationpreference_put`) are shown here too. The two operations come from the
/// app; without them the section stays hidden.
struct PhoneSettingsView: View {
    @AppStorage("phone.appearance") private var appearanceValue = PhoneAppearance.system.rawValue
    @State private var subscription: PhoneSubscriptionState = .loading
    /// The number of the newest load. An older load does not replace the result of a newer load.
    @State private var loadToken = 0

    private let loadSubscription: PhoneSubscriptionLoad
    private let loadNotificationPreferences:
        (() async throws -> PhoneNotificationPreferences)?
    private let saveNotificationPreferences:
        ((PhoneNotificationPreferencesBody) async throws -> Void)?
    private let errorText: (any Error) -> String

    init(
        loadSubscription: @escaping PhoneSubscriptionLoad = PhoneSubscriptionLoader.unconfigured,
        loadNotificationPreferences: (() async throws -> PhoneNotificationPreferences)? = nil,
        saveNotificationPreferences:
            ((PhoneNotificationPreferencesBody) async throws -> Void)? = nil,
        errorText: @escaping (any Error) -> String = { $0.localizedDescription }
    ) {
        self.loadSubscription = loadSubscription
        self.loadNotificationPreferences = loadNotificationPreferences
        self.saveNotificationPreferences = saveNotificationPreferences
        self.errorText = errorText
    }

    private var darkMode: Binding<Bool> {
        Binding {
            PhoneAppearance(storedValue: appearanceValue) == .dark
        } set: { isDark in
            appearanceValue = isDark ? PhoneAppearance.dark.rawValue : PhoneAppearance.system.rawValue
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section(UiText.text("theme.label")) {
                    Toggle(UiText.text("theme.dark"), isOn: darkMode)
                        .accessibilityIdentifier("phone.settings.dark_mode")
                }
                Section(UiText.text("subscription.title")) {
                    PhoneSubscriptionSection(state: subscription) {
                        Task { await loadSubscriptionState() }
                    }
                }

                if let loadNotificationPreferences, let saveNotificationPreferences {
                    PhoneNotificationPreferencesEditor(
                        text: .catalog,
                        errorText: errorText,
                        load: loadNotificationPreferences,
                        save: saveNotificationPreferences
                    )
                }
            }
            .navigationTitle(UiText.text("nav.settings"))
            .accessibilityIdentifier("phone.settings")
            .task { await loadSubscriptionState() }
        }
    }

    /// Reads the subscription details from the loader. The server decides the access level.
    ///
    /// The load token stops a race: when a reload starts during the `.task` load, only the
    /// newest load writes the state. A stale result cannot replace a newer result.
    private func loadSubscriptionState() async {
        loadToken += 1
        let token = loadToken
        subscription = .loading
        let next = await PhoneSubscriptionState.resolve(loadSubscription)
        guard token == loadToken else { return }
        subscription = next
    }
}

#if DEBUG
#Preview {
    PhoneSettingsView(
        loadNotificationPreferences: { .placeholder() },
        saveNotificationPreferences: { _ in }
    )
}
#endif
