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
struct PhoneSettingsView: View {
    @AppStorage("phone.appearance") private var appearanceValue = PhoneAppearance.system.rawValue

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
            }
            .navigationTitle(UiText.text("nav.settings"))
            .accessibilityIdentifier("phone.settings")
        }
    }
}

#if DEBUG
#Preview {
    PhoneSettingsView()
}
#endif
