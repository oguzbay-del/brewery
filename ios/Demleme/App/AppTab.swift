import Foundation

/// Main navigation. The module ids match `ROUTE_MODULES` in `web/src/shell/navigation.ts`.
enum AppTab: String, CaseIterable, Identifiable, Sendable {
    case home
    case recipes
    case batches
    case containers
    case settings

    var id: String { rawValue }

    /// A tab remains visible while module state is unavailable. The server still enforces access.
    func isVisible(for access: ModuleAccess) -> Bool {
        access != .off
    }

    /// Module the screen needs. `nil` means no module (Home, and Settings where modules are shown).
    var moduleID: String? {
        switch self {
        case .home, .settings: nil
        case .recipes, .batches: "core"
        case .containers: "production"
        }
    }

    var titleKey: String { "nav.\(rawValue)" }

    /// True when the screen owns a `NavigationSplitView`: Settings on iPad (modules) and the
    /// recipe and batch list (E11). The shell does not wrap such a screen in a `NavigationStack`.
    var ownsNavigation: Bool {
        switch self {
        case .recipes, .batches, .settings: true
        case .home, .containers: false
        }
    }

    var systemImage: String {
        switch self {
        case .home: "house"
        case .recipes: "book"
        case .batches: "drop"
        case .containers: "shippingbox"
        case .settings: "gearshape"
        }
    }
}
