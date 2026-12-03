import SwiftUI

struct E31StockReceivingView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e31,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E32CalendarView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e32,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E33FermentedRecipeView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e33,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E35SubscriptionView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e35,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E36GlobalSearchView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e36,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E38StyleGuideView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e38,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E39VesselMovementView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e39,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E40UserSwitchView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e40,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}

struct E41UserInvitationView: View {
    let phase: ScreenPackagePhase
    var permission: ScreenPackagePermission = .allowed
    var locale: KatalogLocale = .device
    var onRetry: () -> Void = {}
    var onAction: (String, [String: String]) -> Void = { _, _ in }

    var body: some View {
        ScreenPackageView(
            key: .e41,
            phase: phase,
            permission: permission,
            locale: locale,
            onRetry: onRetry,
            onAction: onAction
        )
    }
}
