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
/// E35 (`pane-sub`): `SubscriptionSections` shows the values of the server and, in Home mode,
/// the App Store purchase.
///
/// E57: the personal notification preferences (`notificationpreference_get` and
/// `notificationpreference_put`) are shown here too. The two operations come from the
/// app; without them the section stays hidden.
struct PhoneSettingsView: View {
    @AppStorage("phone.appearance") private var appearanceValue = PhoneAppearance.system.rawValue
    @State private var subscription: SubscriptionStore

    private let loadNotificationPreferences:
        (() async throws -> PhoneNotificationPreferences)?
    private let saveNotificationPreferences:
        ((PhoneNotificationPreferencesBody) async throws -> Void)?
    private let errorText: (any Error) -> String

    init(
        subscription: SubscriptionStore? = nil,
        loadNotificationPreferences: (() async throws -> PhoneNotificationPreferences)? = nil,
        saveNotificationPreferences:
            ((PhoneNotificationPreferencesBody) async throws -> Void)? = nil,
        errorText: @escaping (any Error) -> String = { $0.localizedDescription }
    ) {
        _subscription = State(initialValue: subscription ?? .unconfigured())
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
                SubscriptionSections(store: subscription)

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
            .modifier(SubscriptionLifecycle(store: subscription))
        }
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
