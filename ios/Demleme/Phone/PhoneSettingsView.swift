import SwiftUI
import UIKit

struct PhoneAppearanceModifier: ViewModifier {
    @AppStorage("phone.appearance") private var appearanceValue = PhoneAppearance.system.rawValue

    func body(content: Content) -> some View {
        content.preferredColorScheme(
            UIDevice.current.userInterfaceIdiom == .phone
                ? PhoneAppearance(storedValue: appearanceValue).preferredColorScheme : nil
        )
    }
}

enum PhoneAppearance: String, CaseIterable, Identifiable {
    case system
    case dark

    var id: String { rawValue }

    init(storedValue: String) {
        self = Self(rawValue: storedValue) ?? .system
    }

    var preferredColorScheme: ColorScheme? {
        switch self {
        case .system: nil
        case .dark: .dark
        }
    }
}

/// Phone settings expose personal presentation controls only. Workspace settings stay on iPad.
///
/// The subscription section reads `subscription_get` and shows the values of the
/// server. It has no purchase control: the purchase flow is a later task.
struct PhoneSettingsView: View {
    @AppStorage("phone.appearance") private var appearanceValue = PhoneAppearance.system.rawValue
    @State private var subscription: PhoneSubscriptionState = .loading

    private let loadSubscription: PhoneSubscriptionLoad

    init(loadSubscription: @escaping PhoneSubscriptionLoad = PhoneSubscriptionLoader.unconfigured) {
        self.loadSubscription = loadSubscription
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
            }
            .navigationTitle(UiText.text("nav.settings"))
            .accessibilityIdentifier("phone.settings")
            .task { await loadSubscriptionState() }
        }
    }

    /// Reads the subscription details from the loader. The server decides the access level.
    private func loadSubscriptionState() async {
        subscription = .loading
        do {
            subscription = .loaded(try await loadSubscription())
        } catch {
            subscription = .failed
        }
    }
}

#if DEBUG
#Preview {
    PhoneSettingsView()
}
#endif
