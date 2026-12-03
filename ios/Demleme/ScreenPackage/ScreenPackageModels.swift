import Foundation

enum ScreenPackageKey: String, CaseIterable, Hashable, Identifiable, Sendable {
    case e31 = "E31"
    case e32 = "E32"
    case e33 = "E33"
    case e34 = "E34"
    case e35 = "E35"
    case e36 = "E36"
    case e38 = "E38"
    case e39 = "E39"
    case e40 = "E40"
    case e41 = "E41"

    var id: String { rawValue }

    var panelID: String {
        switch self {
        case .e31: "pane-rcv"
        case .e32: "pane-cal"
        case .e33: "pane-mead"
        case .e34: "pane-es"
        case .e35: "pane-sub"
        case .e36: "pane-se"
        case .e38: "pane-sg"
        case .e39: "pane-mv"
        case .e40, .e41: "pane-us"
        }
    }

    var mode: KatalogMode {
        switch self {
        case .e39, .e40, .e41: .brewery
        case .e31, .e32, .e33, .e34, .e35, .e36, .e38: .home
        }
    }

    var isIPhoneConsumable: Bool {
        switch self {
        case .e31, .e32, .e33, .e34, .e35, .e36, .e38: true
        case .e39, .e40, .e41: false
        }
    }

    var systemImage: String {
        switch self {
        case .e31: "shippingbox.and.arrow.backward"
        case .e32: "calendar"
        case .e33: "drop"
        case .e34: "exclamationmark.bubble"
        case .e35: "creditcard"
        case .e36: "magnifyingglass"
        case .e38: "chart.bar.xaxis"
        case .e39: "arrow.left.arrow.right"
        case .e40: "person.crop.circle.badge.checkmark"
        case .e41: "person.badge.plus"
        }
    }

    var apiOperations: [String] {
        switch self {
        case .e31: ["stock_lot_list", "stock_movement_list", "stock_receive", "stock_move"]
        case .e32: ["calendar_list", "calendar_plan"]
        case .e33: [
            "recipe_list",
            "recipe_get",
            "recipe_create",
            "recipe_version_get",
            "recipe_version_create",
            "recipe_version_update",
        ]
        case .e34: []
        case .e35: ["billing_get", "subscription_get", "billing_checkout", "billing_portal"]
        case .e36: ["search"]
        case .e38: ["style_guide_list", "style_guide_styles", "style_mapping_list"]
        case .e39: ["vessels_list", "vessels_get"]
        case .e40: ["shareddevices_members", "shareddevices_switch", "shareddevices_lock"]
        case .e41: ["invitations_list", "invitations_create", "invitations_revoke"]
        }
    }

    var writeOperations: [String] {
        switch self {
        case .e31: ["stock_receive", "stock_move"]
        case .e32: ["calendar_plan"]
        case .e33: ["recipe_create", "recipe_version_create", "recipe_version_update"]
        case .e35: ["billing_checkout", "billing_portal"]
        case .e40: ["shareddevices_switch", "shareddevices_lock"]
        case .e41: ["invitations_create", "invitations_revoke"]
        case .e34, .e36, .e38, .e39: []
        }
    }

    var canSubmit: Bool { !writeOperations.isEmpty }

    var moduleID: String? {
        switch self {
        case .e31: "stock"
        case .e32, .e33, .e36, .e38: "core"
        case .e34, .e35: nil
        case .e39: "production"
        case .e40, .e41: "team"
        }
    }

    var hasOwnedImplementation: Bool { self != .e34 }
}

struct ScreenPackageCopy: Equatable, Sendable {
    let title: String
    let subtitle: String

    static func text(for key: ScreenPackageKey, locale: KatalogLocale) -> ScreenPackageCopy {
        let tr: [ScreenPackageKey: ScreenPackageCopy] = [
            .e31: .init(title: "Mal kabul ve stok sayımı", subtitle: "Lot, miktar ve sayım farkları"),
            .e32: .init(title: "Takvim", subtitle: "Program ve geriye planlama"),
            .e33: .init(title: "Mead, cider ve seltzer", subtitle: "Tarif ve işlem görünümü"),
            .e34: .init(title: "Boş ve hata durumları", subtitle: "Yükleme, bağlantı, hata ve izin"),
            .e35: .init(title: "Abonelik", subtitle: "Plan, entitlement ve faturalama"),
            .e36: .init(title: "Arama", subtitle: "Kayıtlarda ve notlarda ara"),
            .e38: .init(title: "Stil kılavuzu", subtitle: "Sunucudaki kılavuz aralıklarını karşılaştır"),
            .e39: .init(title: "Tank hareketi", subtitle: "Transfer, bölme ve birleştirme"),
            .e40: .init(title: "Kullanıcı değiştir", subtitle: "Ortak cihazdaki üyeler"),
            .e41: .init(title: "Kullanıcı davet et", subtitle: "Rol ve çalışma alanı daveti"),
        ]
        let en: [ScreenPackageKey: ScreenPackageCopy] = [
            .e31: .init(title: "Stock receiving and count", subtitle: "Lots, quantities and count differences"),
            .e32: .init(title: "Calendar", subtitle: "Schedule and backward planning"),
            .e33: .init(title: "Mead, cider and seltzer", subtitle: "Recipe and process view"),
            .e34: .init(title: "Empty and error states", subtitle: "Loading, connection, error and permission"),
            .e35: .init(title: "Subscription", subtitle: "Plan, entitlement and billing"),
            .e36: .init(title: "Search", subtitle: "Search records and notes"),
            .e38: .init(title: "Style guide", subtitle: "Compare ranges from the server"),
            .e39: .init(title: "Vessel movement", subtitle: "Transfer, split and merge"),
            .e40: .init(title: "Switch user", subtitle: "Members on the shared device"),
            .e41: .init(title: "Invite user", subtitle: "Role and workspace invitation"),
        ]
        return (locale == .tr ? tr : en)[key]!
    }
}

enum ScreenPackagePhase: Equatable, Sendable {
    case idle
    case loading
    case ready(ScreenPackageSnapshot)
    case empty(ScreenPackageMessage)
    case error(ScreenPackageProblem)
    case permission(ScreenPackageProblem)
}

struct ScreenPackageMessage: Equatable, Sendable {
    let title: String
    let detail: String
}

struct ScreenPackageProblem: Equatable, Sendable {
    let title: String
    let detail: String
    let requestID: String?
}

struct ScreenPackageMetric: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let value: String
    let unit: String
    let footnote: String?
}

enum ScreenPackageTone: String, CaseIterable, Equatable, Sendable {
    case ok
    case warning
    case error
    case info
    case neutral
}

struct ScreenPackageRow: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let detail: String?
    let value: String?
    let tone: ScreenPackageTone
}

struct ScreenPackageSection: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let rows: [ScreenPackageRow]
}

struct ScreenPackageField: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let value: String
    let placeholder: String
    let requiresWritePermission: Bool
}

struct ScreenPackageAction: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let tone: ScreenPackageTone
    let requiresWritePermission: Bool
}

struct ScreenPackageSnapshot: Equatable, Sendable {
    let metrics: [ScreenPackageMetric]
    let sections: [ScreenPackageSection]
    let inspectorFields: [ScreenPackageField]
    let actions: [ScreenPackageAction]
    let notice: ScreenPackageMessage?

    var isEmpty: Bool {
        metrics.isEmpty && sections.isEmpty && inspectorFields.isEmpty && actions.isEmpty
    }
}

enum ScreenPackagePermission: Equatable, Sendable {
    case allowed
    case readOnly(reason: String)
    case denied(reason: String)

    var canWrite: Bool { self == .allowed }
}

struct ScreenPackageViewport: Equatable, Sendable {
    let name: String
    let width: Double
    let height: Double
    let isPad: Bool
    let usesCompactLayout: Bool

    static let acceptanceMatrix: [ScreenPackageViewport] = [
        .init(name: "iPad Pro 11-inch portrait", width: 834, height: 1194, isPad: true, usesCompactLayout: false),
        .init(name: "iPad Pro 11-inch landscape", width: 1194, height: 834, isPad: true, usesCompactLayout: false),
        .init(name: "iPad Pro 13-inch portrait", width: 1024, height: 1366, isPad: true, usesCompactLayout: false),
        .init(name: "iPad Pro 13-inch landscape", width: 1366, height: 1024, isPad: true, usesCompactLayout: false),
        .init(name: "iPhone portrait", width: 393, height: 852, isPad: false, usesCompactLayout: true),
        .init(name: "iPhone landscape", width: 852, height: 393, isPad: false, usesCompactLayout: true),
    ]
}

enum ScreenPackageTheme: String, CaseIterable, Hashable, Sendable {
    case light
    case dark
    case highContrast
    case darkHighContrast
}

struct ScreenPackageAcceptanceCase: Equatable, Sendable {
    let viewport: ScreenPackageViewport
    let theme: ScreenPackageTheme
    let locale: KatalogLocale
    let usesAccessibilityText: Bool

    static let matrix = ScreenPackageViewport.acceptanceMatrix.flatMap { viewport in
        ScreenPackageTheme.allCases.flatMap { theme in
            KatalogLocale.allCases.map { locale in
                ScreenPackageAcceptanceCase(
                    viewport: viewport,
                    theme: theme,
                    locale: locale,
                    usesAccessibilityText: true
                )
            }
        }
    }
}

enum ScreenPackageLayout {
    static func usesSplit(availableWidth: Double, isPad: Bool) -> Bool {
        isPad && availableWidth >= Double(DemlemeMetric.contentMin + DemlemeMetric.inspectorMin + DemlemeMetric.space8)
    }

    static func usesInspectorSheet(availableWidth: Double, isPad: Bool) -> Bool {
        !usesSplit(availableWidth: availableWidth, isPad: isPad)
    }

    static func controlHeight() -> Double {
        Double(DemlemeMetric.tapMin)
    }
}

enum ScreenPackageState {
    static func loaded(
        _ snapshot: ScreenPackageSnapshot,
        permission: ScreenPackagePermission,
        empty: ScreenPackageMessage,
        permissionDenied: ScreenPackageMessage
    ) -> ScreenPackagePhase {
        if case let .denied(reason) = permission {
            return .permission(
                ScreenPackageProblem(
                    title: permissionDenied.title,
                    detail: reason.isEmpty ? permissionDenied.detail : reason,
                    requestID: nil
                )
            )
        }
        return snapshot.isEmpty ? .empty(empty) : .ready(snapshot)
    }

    static func failed(
        _ error: any Error,
        errorMessage: ScreenPackageMessage,
        permissionMessage: ScreenPackageMessage
    ) -> ScreenPackagePhase {
        let apiError = APIError.unwrap(error)
        let requestID = apiError?.requestId
        if apiError?.status == 403 {
            return .permission(
                ScreenPackageProblem(
                    title: permissionMessage.title,
                    detail: permissionMessage.detail,
                    requestID: requestID
                )
            )
        }
        return .error(
            ScreenPackageProblem(
                title: errorMessage.title,
                detail: errorMessage.detail,
                requestID: requestID
            )
        )
    }
}
