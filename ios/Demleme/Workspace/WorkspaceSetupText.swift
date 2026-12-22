import Foundation

/// Text of the workspace setup screen. The catalog key `workspace_setup.<key>` wins when it exists.
/// Until the catalog has these keys, the table below gives the Turkish and English text.
enum WorkspaceSetupText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("workspace_setup.\(key)", locale: locale, fallback: table[key] ?? key)
    }

    /// Display name of a country code, from the system. Falls back to the code.
    static func countryName(_ code: String, locale: KatalogLocale = .device) -> String {
        Locale(identifier: locale.rawValue).localizedString(forRegionCode: code) ?? code
    }

    static let english: [String: String] = [
        "title": "Set up your workspace",
        "subtitle": "Your recipes and batches are kept in a workspace.",
        "name": "Workspace name",
        "name_placeholder": "Home brewery",
        "mode": "How do you brew?",
        "mode_home": "At home",
        "mode_home_detail": "Home mode · simple, smart defaults",
        "mode_business": "I have a brewery",
        "mode_business_detail": "Business mode · many users, tanks, lots",
        "mode_note": "You can change it in Settings at any time.",
        "region": "Data region",
        "region_us": "United States",
        "region_uk": "United Kingdom",
        "country": "Country",
        "time_zone": "Time zone",
        "create": "Create workspace",
        "creating": "Creating workspace",
        "invalid": "The server did not accept the values. Check the fields.",
        "failed": "The workspace could not be created.",
        "limit": "You have the largest number of workspaces.",
        "retry": "Try again",
    ]

    static let turkish: [String: String] = [
        "title": "Çalışma alanını kur",
        "subtitle": "Tariflerin ve partilerin bir çalışma alanında saklanır.",
        "name": "Çalışma alanı adı",
        "name_placeholder": "Ev bira atölyesi",
        "mode": "Nasıl demliyorsun?",
        "mode_home": "Evde",
        "mode_home_detail": "Ev modu · sade, akıllı varsayılanlar",
        "mode_business": "Bira fabrikam var",
        "mode_business_detail": "İşletme modu · çoklu kullanıcı, tanklar, lotlar",
        "mode_note": "Ayarlardan her an değiştirebilirsin.",
        "region": "Veri bölgesi",
        "region_us": "ABD",
        "region_uk": "İngiltere",
        "country": "Ülke",
        "time_zone": "Saat dilimi",
        "create": "Çalışma alanını oluştur",
        "creating": "Çalışma alanı oluşturuluyor",
        "invalid": "Sunucu değerleri kabul etmedi. Alanları kontrol et.",
        "failed": "Çalışma alanı oluşturulamadı.",
        "limit": "En fazla çalışma alanı sayısına ulaştın.",
        "retry": "Tekrar dene",
    ]
}
