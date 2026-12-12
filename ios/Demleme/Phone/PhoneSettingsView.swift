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
    /// The number of the newest load. An older load does not replace the result of a newer load.
    @State private var loadToken = 0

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
    PhoneSettingsView()
}
#endif
