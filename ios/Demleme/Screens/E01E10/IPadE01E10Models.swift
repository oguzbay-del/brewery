import Foundation

enum IPadProductMode: String, CaseIterable, Sendable {
    case home
    case business

    func title(locale: KatalogLocale) -> String {
        switch (self, locale) {
        case (.home, _):
            IPadText.localized(
                "ipad.e01e10.mode.home",
                tr: "Ev",
                en: "Home",
                locale: locale
            )
        case (.business, _):
            IPadText.localized(
                "ipad.e01e10.mode.business",
                tr: "İşletme",
                en: "Business",
                locale: locale
            )
        }
    }
}

enum IPadScreenKey: String, CaseIterable, Identifiable, Hashable, Sendable {
    case e01, e02, e03, e04, e05, e06, e07, e08, e09, e10

    var id: String { rawValue }
    var number: Int { Int(rawValue.dropFirst()) ?? 0 }
    var displayKey: String { rawValue.uppercased() }

    var panelID: String {
        switch self {
        case .e01: "pane-wiz"
        case .e02: "pane-ed"
        case .e03: "pane-tl"
        case .e04: "pane-bd"
        case .e05: "pane-pp"
        case .e06: "pane-fe"
        case .e07: "pane-inv"
        case .e08: "pane-st"
        case .e09: "pane-pr"
        case .e10: "pane-ob"
        }
    }

    var mode: IPadProductMode {
        self == .e09 ? .business : .home
    }

    var systemImage: String {
        switch self {
        case .e01: "wand.and.stars"
        case .e02: "pencil.and.list.clipboard"
        case .e03: "timeline.selection"
        case .e04: "flame"
        case .e05: "doc.text.viewfinder"
        case .e06: "chart.xyaxis.line"
        case .e07: "shippingbox"
        case .e08: "gearshape"
        case .e09: "chart.bar"
        case .e10: "door.left.hand.open"
        }
    }

    var apiNames: [String] {
        switch self {
        case .e01:
            ["equipment_list", "style_guide_list", "style_list"]
        case .e02, .e03:
            ["recipe_list", "recipe_get"]
        case .e04:
            ["batch_list", "batchstep_list", "brewdaypackage_latest"]
        case .e05:
            ["scanned_document_list", "scanned_document_get"]
        case .e06:
            ["batch_list", "measurement_list", "batch_get", "batchstep_list", "recipe_version_get"]
        case .e07:
            ["stock_totals", "stock_lot_list", "shopping_list"]
        case .e08:
            ["settings_get", "meta_modules_get"]
        case .e09:
            ["vessels_list", "batch_list"]
        case .e10:
            ["me_session_get", "equipment_list"]
        }
    }

    var title: String { IPadText.screenTitle(self) }

    func hasDetail(for recordID: String) -> Bool {
        switch self {
        case .e02, .e03, .e04, .e05, .e06: !recordID.isEmpty
        case .e01, .e07, .e08, .e09, .e10: false
        }
    }

    var implementationGap: String? {
        switch self {
        case .e01:
            IPadText.gap("recipe_create")
        case .e02:
            IPadText.gap("recipe_version_update")
        case .e03:
            IPadText.gap("boil_schedule_endpoint")
        case .e04:
            IPadText.gap("live_activity")
        case .e05:
            IPadText.gap("paper_correction_write")
        case .e06:
            IPadText.gap("measurement_write_permission")
        case .e07:
            IPadText.gap("shopping_list_write")
        case .e08:
            IPadText.gap("settings_write_and_connected_apps_host")
        case .e09:
            IPadText.gap("vessel_batch_association")
        case .e10:
            IPadText.gap("onboarding_workspace_and_auth_host")
        }
    }
}

struct IPadRecordField: Equatable, Identifiable, Sendable {
    let label: String
    let value: String

    var id: String { label }
}

struct IPadScreenRecord: Equatable, Identifiable, Sendable {
    let id: String
    let title: String
    let summary: String?
    let fields: [IPadRecordField]
}

struct IPadScreenSection: Equatable, Identifiable, Sendable {
    let title: String
    let records: [IPadScreenRecord]

    var id: String { title }
}

struct IPadScreenSnapshot: Equatable, Sendable {
    let sections: [IPadScreenSection]
    /// E06 batch detail: gravity and temperature chart with the profile target (T3.19).
    var fermentationChart: FermentationChartData?

    var isEmpty: Bool { sections.allSatisfy(\.records.isEmpty) }
    var recordCount: Int { sections.reduce(0) { $0 + $1.records.count } }
}

enum IPadScreenFailure: Error, Equatable, Sendable {
    case noWorkspace
    case signInRequired
    case forbidden
    case unavailable
    case request(requestID: String?)

    static func from(_ error: any Error) -> IPadScreenFailure {
        guard let apiError = APIError.unwrap(error) else {
            return .unavailable
        }
        switch apiError.status {
        case 401: return .signInRequired
        case 403: return .forbidden
        case 404: return .forbidden
        default: return .request(requestID: apiError.requestId)
        }
    }
}

enum IPadText {
    enum Section: Hashable, Sendable {
        case account
        case batches
        case boilSchedule
        case brewDayPackage
        case documents
        case equipment
        case fermentation
        case measurements
        case modules
        case recipes
        case settings
        case shopping
        case steps
        case stockLots
        case stockTotals
        case styleGuides
        case styles
        case vessels
        case workspaces
    }

    static func screenTitle(_ screen: IPadScreenKey, locale: KatalogLocale = .device) -> String {
        let titles: [IPadScreenKey: (tr: String, en: String)] = [
            .e01: ("Tarif sihirbazı", "Recipe wizard"),
            .e02: ("Tarif editörü", "Recipe editor"),
            .e03: ("Kaynatma programı", "Boil schedule"),
            .e04: ("Demleme günü", "Brew day"),
            .e05: ("Kâğıt, aktarma ve düzeltme", "Paper, transfer, and correction"),
            .e06: ("Fermantasyon", "Fermentation"),
            .e07: ("Stok ve alışveriş listesi", "Inventory and shopping list"),
            .e08: ("Ayarlar", "Settings"),
            .e09: ("Üretim panosu", "Production board"),
            .e10: ("İlk açılış", "Onboarding"),
        ]
        let value = titles[screen]!
        return localized(
            "ipad.e01e10.screen.\(screen.rawValue)",
            tr: value.tr,
            en: value.en,
            locale: locale
        )
    }

    static func state(_ key: String, locale: KatalogLocale = .device) -> String {
        let values: [String: (tr: String, en: String)] = [
            "loading": ("Yükleniyor", "Loading"),
            "empty": ("Veri yok", "No data"),
            "error": ("Veri yüklenemedi", "Could not load data"),
            "retry": ("Yeniden dene", "Try again"),
            "permission": ("Bu içeriği görüntüleme izni yok", "You do not have permission to view this content"),
            "no_workspace": ("Bir çalışma alanı seç", "Choose a workspace"),
            "sign_in": ("Oturum aç", "Sign in"),
            "signed_in": ("Oturum açık", "Signed in"),
            "sign_in_required": ("Oturum gerekli", "Sign in required"),
            "account": ("Hesap", "Account"),
            "empty_message": (
                "Sunucu bu çalışma alanı için kayıt döndürmedi.",
                "The server returned no records for this workspace."
            ),
            "error_message": ("Bağlantıyı denetle ve yeniden dene.", "Check the connection and try again."),
            "first_launch_title": ("Kurulum", "Setup"),
            "first_launch_message": (
                "Modu ve bölgeyi seç. Ekipmanı ekle. Sonra oturum aç.",
                "Choose the mode and the region. Add the equipment. Then sign in."
            ),
            "api": ("API", "API"),
            "gap": ("Uygulama açığı", "Implementation gap"),
            "screen": ("Ekran", "Screen"),
            "mode": ("Mod", "Mode"),
            "records": ("Kayıt", "Records"),
            "details": ("Ayrıntılar", "Details"),
            "fixture": ("UI sınama kaydı", "UI test fixture"),
            "calendar": ("Takvim", "Calendar"),
            "plan": ("Planla", "Plan"),
            "target_date": ("Hazır olma tarihi", "Ready date"),
            "recipe_version_id": ("Tarif sürümü kimliği", "Recipe version ID"),
        ]
        let value = values[key]!
        return localized("ipad.e01e10.state.\(key)", tr: value.tr, en: value.en, locale: locale)
    }

    static func gap(_ key: String, locale: KatalogLocale = .device) -> String {
        let values: [String: (tr: String, en: String)] = [
            "recipe_create": (
                "Tarif taslağı oluşturma, paylaşılan düzenleyici girişine bağlı.",
                "Recipe draft creation is blocked on the shared editor entry point."
            ),
            "recipe_version_update": (
                "ETag tabanlı düzenleme, paylaşılan tarif editörü sözleşmesine bağlı.",
                "ETag-based editing is blocked on the shared recipe editor integration."
            ),
            "boil_schedule_endpoint": (
                "Kaynatma adımları için bağımsız API görünümü yok.",
                "No separate API view exists for boil schedule steps."
            ),
            "live_activity": (
                "Canlı Aktivite hedefi ve gerçek uygulama girişi gerekli.",
                "A Live Activity target and the production host entry are required."
            ),
            "paper_correction_write": (
                "Kâğıt düzeltme yazma akışı için ayrı API sözleşmesi yok.",
                "No separate API contract exists for paper-correction writes."
            ),
            "measurement_write_permission": (
                "Ölçüm yazma, sunucudan alınan ölçüm iznine bağlı.",
                "Measurement writes depend on permission returned by the server."
            ),
            "shopping_list_write": (
                "Alışveriş öğesi işaretleme, paylaşılan yazma iznine bağlı.",
                "Shopping-list updates depend on the shared write-permission integration."
            ),
            "settings_write_and_connected_apps_host": (
                "Ayarlar yazma ve bağlı uygulamalar, paylaşılan Ayarlar girişine bağlı.",
                "Settings writes and connected apps depend on the shared Settings entry point."
            ),
            "vessel_batch_association": (
                "Tank-parti eşleştirmesi için doğrulanmış API alanı yok.",
                "No verified API field associates a vessel with a batch."
            ),
            "onboarding_workspace_and_auth_host": (
                "Çalışma alanı, giriş ve profil kurulumu ortak uygulama köküne bağlı.",
                "Workspace, sign-in, and profile setup depend on the shared app root."
            ),
        ]
        let value = values[key]!
        return localized("ipad.e01e10.gap.\(key)", tr: value.tr, en: value.en, locale: locale)
    }

    static func section(_ section: Section, locale: KatalogLocale = .device) -> String {
        let values: [Section: (tr: String, en: String)] = [
            .account: ("Hesap", "Account"),
            .batches: ("Partiler", "Batches"),
            .boilSchedule: ("Kaynatma programı", "Boil schedule"),
            .brewDayPackage: ("Demleme günü paketi", "Brew-day package"),
            .documents: ("Taranan belgeler", "Scanned documents"),
            .equipment: ("Ekipman", "Equipment"),
            .fermentation: ("Fermantasyon", "Fermentation"),
            .measurements: ("Ölçümler", "Measurements"),
            .modules: ("Modüller", "Modules"),
            .recipes: ("Tarifler", "Recipes"),
            .settings: ("Çalışma alanı ayarları", "Workspace settings"),
            .shopping: ("Alışveriş listesi", "Shopping list"),
            .steps: ("Demleme adımları", "Brew-day steps"),
            .stockLots: ("Stok lotları", "Stock lots"),
            .stockTotals: ("Stok toplamları", "Stock totals"),
            .styleGuides: ("Stil kılavuzları", "Style guides"),
            .styles: ("Stiller", "Styles"),
            .vessels: ("Tanklar", "Vessels"),
            .workspaces: ("Çalışma alanları", "Workspaces"),
        ]
        let value = values[section]!
        return localized(
            "ipad.e01e10.section.\(section)",
            tr: value.tr,
            en: value.en,
            locale: locale
        )
    }

    static func fieldLabel(_ key: String, locale: KatalogLocale = .device) -> String {
        let values: [String: (tr: String, en: String)] = [
            "id": ("Kimlik", "ID"),
            "stage": ("Aşama", "Stage"),
            "status": ("Durum", "Status"),
            "kind": ("Tür", "Kind"),
            "type": ("Tür", "Type"),
            "method": ("Yöntem", "Method"),
            "mode": ("Mod", "Mode"),
            "region": ("Bölge", "Region"),
            "code": ("Kod", "Code"),
            "recipe_id": ("Tarif", "Recipe"),
            "batch_id": ("Parti", "Batch"),
            "ingredient_name": ("Malzeme", "Ingredient"),
            "lot_code": ("Lot", "Lot"),
            "quantity": ("Miktar", "Quantity"),
            "unit": ("Birim", "Unit"),
            "measured_at": ("Ölçüm zamanı", "Measured at"),
            "value": ("Değer", "Value"),
            "source": ("Kaynak", "Source"),
            "version": ("Sürüm", "Version"),
            "content_version": ("İçerik sürümü", "Content version"),
            "updated_at": ("Güncelleme", "Updated"),
            "created_at": ("Oluşturma", "Created"),
            "expires_at": ("Oturum bitişi", "Session expires"),
            "display_name": ("Görünen ad", "Display name"),
            "contact_email": ("E-posta", "Email"),
            "checked": ("İşaretli", "Checked"),
            "read_only": ("Salt okunur", "Read only"),
            "enabled": ("Açık", "Enabled"),
            "form_type": ("Form türü", "Form type"),
            "content_type": ("İçerik türü", "Content type"),
            "size_bytes": ("Boyut (bayt)", "Size (bytes)"),
            "sha256": ("SHA-256", "SHA-256"),
            "legal_hold": ("Yasal saklama", "Legal hold"),
        ]
        guard let value = values[key] else {
            return key.replacingOccurrences(of: "_", with: " ").capitalized
        }
        return localized(
            "ipad.e01e10.field.\(key)",
            tr: value.tr,
            en: value.en,
            locale: locale
        )
    }

    static func boolean(_ value: Bool, locale: KatalogLocale = .device) -> String {
        let key = value ? "yes" : "no"
        return localized(
            "ipad.e01e10.boolean.\(key)",
            tr: value ? "Evet" : "Hayır",
            en: value ? "Yes" : "No",
            locale: locale
        )
    }

    static func localized(
        _ key: String,
        tr: String,
        en: String,
        locale: KatalogLocale = .device
    ) -> String {
        UiText.text(key, locale: locale, fallback: locale == .tr ? tr : en)
    }
}
