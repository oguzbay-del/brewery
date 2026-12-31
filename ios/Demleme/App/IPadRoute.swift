import Foundation

/// Sidebar groups for `IPadRoute`.
enum IPadRouteSection: String, CaseIterable, Identifiable, Sendable {
    case recipes
    case production
    case workspace

    var id: String { rawValue }

    var title: String {
        switch self {
        case .recipes: UiText.text("nav.recipes")
        case .production: UiText.text("module.production")
        case .workspace: UiText.text("nav.settings")
        }
    }
}

/// iPad sidebar routes (#803). Each route opens an existing screen that has a live service
/// and needs no record id. The iPhone does not show these routes (plan › iPhone kapsamı).
/// The device split is a user interface rule only; the server checks the permission.
enum IPadRoute: String, CaseIterable, Identifiable, Sendable {
    case waterMash // E12
    case mashYeast // E13
    case tools // E16
    case recipeKinds // E33
    case search // E36
    case fermentationProfiles // E27
    case importMatch // E14
    case today // E19
    case todayLayout // E56
    case `operator` // E55
    case productionBoard // E09
    case inbox // E61
    case approvals // E20
    case yeast // E25
    case reports // E26
    case stock // E07
    case receiving // E31
    case vesselMove // E39
    case lotTrace // E50
    case calendar // E32
    case labelInfo // E44
    case alertRules // E28
    case equipment // E29
    case calibration // E54
    case devices // E30
    case invitations // E41
    case sharedDevice // E40
    case workspaceMode // E58
    case connectedApps // E08
    case account // E62
    case data // E08, Settings > Data
    case preferences // E08, units, appearance and notifications
    case support // E63
    case deviations // E43
    case tanks // E49
    case notificationRouting // E57
    case packageDefinitions // E59
    case customIngredient // E52
    case auditLog // E42
    case ingredientLibrary // E17
    case subscription // E35
    case cipPackaging // E22
    case tankRound // E45
    case waterReport // E53
    case suppliers // E73
    case purchaseOrders // E75
    case tradeCards // E08, trade master data (#2283)
    case finishedStock // E68
    case expectedDeliveries // E76
    case customers // E65
    case packagingOrders // E77
    case checklistTemplates // E88
    case checklistFill // E89

    var id: String { rawValue }

    /// Tab selection value. The prefix keeps it different from every `AppTab` raw value.
    var tabValue: String { "ipad.\(rawValue)" }

    var screenKeys: String { info.screenKeys }
    var section: IPadRouteSection { info.section }
    var systemImage: String { info.systemImage }
    /// Module that the screen needs, as in `SCREEN_ROUTES` (`web/src/shell/navigation.ts`).
    /// `nil` means no module, or a screen that the web map does not list yet.
    var moduleID: String? { info.moduleID }
    /// True when the screen has its own `NavigationStack` or `NavigationSplitView`.
    var ownsNavigation: Bool { info.ownsNavigation }

    func title(locale: KatalogLocale = .device) -> String {
        let fallback = locale == .tr ? info.turkish : info.english
        return UiText.text(info.titleKey ?? "", locale: locale, fallback: fallback)
    }

    /// False for the screens of a Business module (scope v2). A Home workspace does not show them.
    var isInHomeMode: Bool {
        switch self {
        case .suppliers, .purchaseOrders, .tradeCards: false
        case .finishedStock, .expectedDeliveries, .packagingOrders: false
        case .checklistTemplates, .checklistFill, .customers: false
        default: true
        }
    }

    /// False for the screens of the member's own account. A PIN opens a shared iPad (E40), and the
    /// server refuses these changes from such a session.
    var isOnSharedDevice: Bool {
        switch self {
        case .account, .connectedApps: false
        default: true
        }
    }

    static func route(forTabValue value: String) -> IPadRoute? {
        allCases.first { $0.tabValue == value }
    }

    private var info: IPadRouteInfo { IPadRouteInfo.info(for: self) }
}

/// Static data for one `IPadRoute`.
struct IPadRouteInfo: Sendable {
    static func info(for route: IPadRoute) -> IPadRouteInfo {
        table[route] ?? missing
    }

    static let missing = IPadRouteInfo(
        screenKeys: "", section: .recipes, systemImage: "questionmark", moduleID: nil,
        titleKey: nil, english: "", turkish: ""
    )

    // A table, not a switch: one switch with 20 cases is over the SwiftLint complexity limit.
    private static let table: [IPadRoute: IPadRouteInfo] = [
        .suppliers: IPadRouteInfo(
            screenKeys: "E73", section: .production, systemImage: "truck.box", moduleID: "production",
            titleKey: "purchasing.title_suppliers", english: "Suppliers", turkish: "Tedarikçiler"
        ),
        .purchaseOrders: IPadRouteInfo(
            screenKeys: "E75", section: .production, systemImage: "cart", moduleID: "production",
            titleKey: "purchasing.title_orders",
            english: "Purchase orders", turkish: "Satın alma siparişleri"
        ),
        .finishedStock: IPadRouteInfo(
            screenKeys: "E68", section: .production, systemImage: "shippingbox.circle", moduleID: "production",
            titleKey: "finished_stock.title", english: "Finished stock", turkish: "Mamul stok"
        ),
        .expectedDeliveries: IPadRouteInfo(
            screenKeys: "E76", section: .production, systemImage: "truck.box.badge.clock", moduleID: "production",
            titleKey: "receiving.title", english: "Expected deliveries", turkish: "Beklenen teslimatlar"
        ),
        .customers: IPadRouteInfo(
            screenKeys: "E65", section: .production, systemImage: "person.2", moduleID: "production",
            titleKey: "customers.title", english: "Customers", turkish: "Müşteriler"
        ),
        .packagingOrders: IPadRouteInfo(
            screenKeys: "E77", section: .production, systemImage: "shippingbox.and.arrow.backward",
            moduleID: "production", titleKey: "packaging_orders.title",
            english: "Packaging orders", turkish: "Paketleme iş emirleri"
        ),
        .checklistTemplates: IPadRouteInfo(
            screenKeys: "E88", section: .production, systemImage: "list.bullet.rectangle",
            moduleID: "production", titleKey: "checklists.title_templates",
            english: "Checklist templates", turkish: "Kontrol listesi şablonları"
        ),
        .checklistFill: IPadRouteInfo(
            screenKeys: "E89", section: .production, systemImage: "checklist.checked",
            moduleID: "production", titleKey: "checklists.title_fill",
            english: "Checklists", turkish: "Kontrol listeleri"
        ),
        .tradeCards: IPadRouteInfo(
            screenKeys: "E08-trade", section: .workspace, systemImage: "building.2", moduleID: nil,
            titleKey: "trade.title", english: "Purchasing and sales cards", turkish: "Satın alma ve satış kartları"
        ),
        .stock: IPadRouteInfo(
            screenKeys: "E07", section: .production, systemImage: "shippingbox", moduleID: "stock",
            titleKey: "daily.stock_title", english: "Stock and shopping", turkish: "Stok ve alışveriş"
        ),
        .productionBoard: IPadRouteInfo(
            screenKeys: "E09", section: .production, systemImage: "chart.bar", moduleID: "production",
            titleKey: "production_board.title", english: "Production board", turkish: "Üretim panosu"
        ),
        .waterMash: IPadRouteInfo(
            screenKeys: "E12", section: .recipes, systemImage: "drop.triangle", moduleID: "core",
            titleKey: "water_profiles.title", english: "Water and mash", turkish: "Su ve mash"
        ),
        .mashYeast: IPadRouteInfo(
            screenKeys: "E13", section: .recipes, systemImage: "thermometer.medium", moduleID: "core",
            titleKey: nil, english: "Mash and yeast", turkish: "Mash ve maya"
        ),
        .tools: IPadRouteInfo(
            screenKeys: "E16", section: .recipes, systemImage: "function", moduleID: nil,
            titleKey: nil, english: "Tools", turkish: "Araçlar"
        ),
        .recipeKinds: IPadRouteInfo(
            screenKeys: "E33", section: .recipes, systemImage: "wineglass", moduleID: "core",
            titleKey: "alternative_recipe.title",
            english: "New alternative drink", turkish: "Yeni alternatif içecek",
            ownsNavigation: true
        ),
        .search: IPadRouteInfo(
            screenKeys: "E36", section: .recipes, systemImage: "magnifyingglass", moduleID: "core",
            titleKey: "search.title", english: "Search", turkish: "Ara"
        ),
        .fermentationProfiles: IPadRouteInfo(
            screenKeys: "E27", section: .recipes, systemImage: "chart.line.uptrend.xyaxis", moduleID: "core",
            titleKey: nil, english: "Fermentation profiles", turkish: "Fermantasyon profilleri"
        ),
        .importMatch: IPadRouteInfo(
            screenKeys: "E14", section: .recipes, systemImage: "square.and.arrow.down", moduleID: "core",
            titleKey: nil, english: "Import", turkish: "İçe aktar"
        ),
        .today: IPadRouteInfo(
            screenKeys: "E19", section: .production, systemImage: "sun.max", moduleID: nil,
            titleKey: nil, english: "Today", turkish: "Bugün"
        ),
        .todayLayout: IPadRouteInfo(
            screenKeys: "E56", section: .production, systemImage: "slider.horizontal.3", moduleID: "core",
            titleKey: "today.layout.title", english: "Edit Today", turkish: "Bugün görünümü"
        ),
        .`operator`: IPadRouteInfo(
            screenKeys: "E55", section: .production, systemImage: "rectangle.3.group", moduleID: "production",
            titleKey: nil, english: "Operator view", turkish: "Operatör görünümü"
        ),
        .inbox: IPadRouteInfo(
            screenKeys: "E61", section: .production, systemImage: "bell", moduleID: nil,
            titleKey: nil, english: "Notifications", turkish: "Bildirimler"
        ),
        .approvals: IPadRouteInfo(
            screenKeys: "E20", section: .production, systemImage: "checkmark.seal", moduleID: nil,
            titleKey: "approvals.title", english: "Approvals", turkish: "Onaylar"
        ),
        .yeast: IPadRouteInfo(
            screenKeys: "E25", section: .production, systemImage: "allergens", moduleID: nil,
            titleKey: "yeast.title", english: "Yeast management", turkish: "Maya yönetimi"
        ),
        .reports: IPadRouteInfo(
            screenKeys: "E26", section: .production, systemImage: "chart.bar.doc.horizontal", moduleID: nil,
            titleKey: "reports.title", english: "Reports", turkish: "Raporlar"
        ),
        .receiving: IPadRouteInfo(
            screenKeys: "E31", section: .production, systemImage: "tray.and.arrow.down", moduleID: "stock",
            titleKey: "stock_receiving.title",
            english: "Stock receiving", turkish: "Mal kabul ve stok sayımı",
            ownsNavigation: true
        ),
        .vesselMove: IPadRouteInfo(
            screenKeys: "E39", section: .production, systemImage: "arrow.left.arrow.right", moduleID: "production",
            titleKey: "tank_movement.title", english: "Tank movement", turkish: "Tank hareketi", ownsNavigation: true
        ),
        .lotTrace: IPadRouteInfo(
            screenKeys: "E50", section: .production, systemImage: "point.3.connected.trianglepath.dotted",
            moduleID: "stock", titleKey: nil,
            english: "Lot traceability", turkish: "Lot izlenebilirlik"
        ),
        .calendar: IPadRouteInfo(
            screenKeys: "E32", section: .production, systemImage: "calendar", moduleID: "core",
            titleKey: nil, english: "Calendar", turkish: "Takvim"
        ),
        .labelInfo: IPadRouteInfo(
            screenKeys: "E44", section: .production, systemImage: "tag", moduleID: "production",
            titleKey: nil, english: "Label information", turkish: "Etiket bilgisi"
        ),
        .alertRules: IPadRouteInfo(
            screenKeys: "E28", section: .workspace, systemImage: "bell.badge", moduleID: nil,
            titleKey: nil, english: "Alert rules", turkish: "Alarm kuralları"
        ),
        .equipment: IPadRouteInfo(
            screenKeys: "E29", section: .workspace, systemImage: "wrench.and.screwdriver", moduleID: "core",
            titleKey: "equipment.title", english: "Equipment", turkish: "Ekipman"
        ),
        .calibration: IPadRouteInfo(
            screenKeys: "E54", section: .workspace, systemImage: "scope", moduleID: "core",
            titleKey: "calibration.title", english: "Calibration", turkish: "Kalibrasyon"
        ),
        .devices: IPadRouteInfo(
            screenKeys: "E30", section: .workspace, systemImage: "sensor", moduleID: nil,
            titleKey: nil, english: "Paired devices", turkish: "Eşleşmiş cihazlar"
        ),
        .invitations: IPadRouteInfo(
            screenKeys: "E41", section: .workspace, systemImage: "person.badge.plus", moduleID: "team",
            titleKey: "invitation.title", english: "Invite user", turkish: "Kullanıcı davet et"
        ),
        .sharedDevice: IPadRouteInfo(
            screenKeys: "E40", section: .workspace, systemImage: "person.2.badge.key", moduleID: "team",
            titleKey: "shared_device.mode_title", english: "Shared device", turkish: "Ortak cihaz"
        ),
        .workspaceMode: IPadRouteInfo(
            screenKeys: "E58", section: .workspace, systemImage: "house.and.flag", moduleID: nil,
            titleKey: "workspace_mode.title", english: "Mode", turkish: "Mod"
        ),
        .connectedApps: IPadRouteInfo(
            screenKeys: "E08", section: .workspace, systemImage: "link", moduleID: nil,
            titleKey: "connected_apps.title",
            english: "Connected apps", turkish: "Bağlı uygulamalar",
            ownsNavigation: true
        ),
        .data: IPadRouteInfo(
            screenKeys: "E08-data", section: .workspace, systemImage: "externaldrive", moduleID: nil,
            titleKey: nil, english: "Data", turkish: "Veri"
        ),
        .preferences: IPadRouteInfo(
            screenKeys: "E08-preferences", section: .workspace, systemImage: "gearshape", moduleID: nil,
            titleKey: "e08.title", english: "Preferences", turkish: "Tercihler"
        ),
        .account: IPadRouteInfo(
            screenKeys: "E62", section: .workspace, systemImage: "person.crop.circle", moduleID: nil,
            titleKey: "account.title", english: "Account", turkish: "Hesap"
        ),
        .support: IPadRouteInfo(
            screenKeys: "E63", section: .workspace, systemImage: "questionmark.circle", moduleID: "core",
            titleKey: "support.title", english: "Help and support", turkish: "Yardım ve destek",
            ownsNavigation: true
        ),
        .deviations: IPadRouteInfo(
            screenKeys: "E43", section: .production, systemImage: "exclamationmark.triangle", moduleID: "production",
            titleKey: "deviation_record.title", english: "Deviation record", turkish: "Sapma kaydı"
        ),
        .tanks: IPadRouteInfo(
            screenKeys: "E49", section: .production, systemImage: "cylinder", moduleID: "production",
            titleKey: "tank_detail.title", english: "Tank detail", turkish: "Tank detayı"
        ),
        .notificationRouting: IPadRouteInfo(
            screenKeys: "E57", section: .workspace, systemImage: "bell.and.waves.left.and.right", moduleID: "core",
            titleKey: nil, english: "Notification routing", turkish: "Bildirim yönlendirme"
        ),
        .packageDefinitions: IPadRouteInfo(
            screenKeys: "E59", section: .workspace, systemImage: "shippingbox", moduleID: "production",
            titleKey: nil, english: "Containers", turkish: "Kaplar"
        ),
        .customIngredient: IPadRouteInfo(
            screenKeys: "E52", section: .recipes, systemImage: "leaf.circle", moduleID: "core",
            titleKey: nil, english: "Add own ingredient", turkish: "Kendi malzemeni ekle"
        ),
        .auditLog: IPadRouteInfo(
            screenKeys: "E42", section: .workspace, systemImage: "list.bullet.clipboard", moduleID: "team",
            titleKey: "audit_log.title", english: "Audit log", turkish: "Denetim kaydı"
        ),
        .ingredientLibrary: IPadRouteInfo(
            screenKeys: "E17", section: .recipes, systemImage: "books.vertical", moduleID: "core",
            titleKey: nil, english: "Ingredient library", turkish: "Malzeme kütüphanesi"
        ),
        .subscription: IPadRouteInfo(
            screenKeys: "E35", section: .workspace, systemImage: "creditcard", moduleID: nil,
            titleKey: "subscription.title", english: "Subscription", turkish: "Abonelik"
        ),
        .cipPackaging: IPadRouteInfo(
            screenKeys: "E22", section: .production, systemImage: "bubbles.and.sparkles", moduleID: "production",
            titleKey: "ipad_route.cip_packaging", english: "CIP and packaging", turkish: "CIP ve paketleme"
        ),
        .tankRound: IPadRouteInfo(
            screenKeys: "E45", section: .production, systemImage: "checklist", moduleID: "production",
            titleKey: "tank_round.title", english: "Daily tank round", turkish: "Günlük tank turu"
        ),
        .waterReport: IPadRouteInfo(
            screenKeys: "E53", section: .recipes, systemImage: "doc.text.magnifyingglass", moduleID: "core",
            titleKey: "water.report.title", english: "Water analysis report", turkish: "Su analizi raporu"
        ),
    ]

    let screenKeys: String
    let section: IPadRouteSection
    let systemImage: String
    let moduleID: String?
    /// Catalog key for the title. `nil` when the catalog has no title for the screen yet.
    let titleKey: String?
    let english: String
    let turkish: String
    var ownsNavigation = false
}
