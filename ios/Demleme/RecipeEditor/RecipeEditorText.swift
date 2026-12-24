import Foundation

/// Text of the recipe editor and reader. Catalog keys (`recipe_reader.*`, `recipe_draft.*`) are
/// used where the catalog has the text. The other keys use `recipe_editor.<key>` with the table
/// below as the fallback for a missing key.
enum RecipeEditorText {
    static func catalog(_ key: String, _ values: [String: String] = [:], locale: KatalogLocale = .device) -> String {
        UiText.text(key, values, locale: locale)
    }

    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("recipe_editor.\(key)", locale: locale, fallback: table[key] ?? key)
    }

    /// The share with one decimal and the percent sign, in the form of the locale.
    static func share(_ share: Double, locale: KatalogLocale = .device) -> String {
        (share / 100).formatted(
            .percent.precision(.fractionLength(1)).locale(Locale(identifier: locale.rawValue))
        )
    }

    /// The line name, or the catalog text for a line without a name.
    static func lineName(_ line: RecipeLine) -> String {
        line.name.isEmpty ? catalog("recipe_reader.unnamed_ingredient") : line.name
    }

    /// Amount label of a section, from the catalog.
    static func amountLabel(_ section: RecipeLineSection) -> String {
        catalog(section == .miscs ? "recipe_reader.amount" : "recipe_reader.amount_kg")
    }

    /// The status of a version, from the catalog. An unknown status shows as the server sent it.
    static func status(_ status: String) -> String {
        switch status {
        case "draft": catalog("recipe_reader.status_draft")
        case "approved", "released": catalog("recipe_reader.status_approved")
        default: status
        }
    }

    static let english: [String: String] = [
        "add_line": "Add line",
        "edit_line": "Edit line",
        "remove_line": "Remove",
        "library": "Ingredient library",
        "library_search": "Search the library",
        "library_empty": "No ingredients found.",
        "library_error": "The library could not be loaded.",
        "selected": "Selected",
        "done": "Done",
        "publish": "Publish",
        "publishing": "Publishing",
        "published": "Published",
        "publish_title": "Publish this draft?",
        "publish_message": "A published version cannot be changed. New changes go into a new draft.",
        "start_draft": "New draft",
        "locked": "This recipe is locked.",
        "figures": "Calculated values",
        "no_figures": "The server has no calculated values for this version.",
        "read_only": "Open the recipe on iPad or the web to edit it.",
        "empty": "This recipe has no version yet.",
        "load_error": "The recipe could not be loaded.",
        "retry": "Try again",
        "failed": "The server did not accept the change.",
        "unsaved": "Unsaved changes",
        "discard": "Discard changes",
    ]

    static let turkish: [String: String] = [
        "add_line": "Satır ekle",
        "edit_line": "Satırı düzenle",
        "remove_line": "Kaldır",
        "library": "Malzeme kütüphanesi",
        "library_search": "Kütüphanede ara",
        "library_empty": "Malzeme bulunamadı.",
        "library_error": "Kütüphane yüklenemedi.",
        "selected": "Seçilen",
        "done": "Bitti",
        "publish": "Yayınla",
        "publishing": "Yayınlanıyor",
        "published": "Yayınlandı",
        "publish_title": "Bu taslak yayınlansın mı?",
        "publish_message": "Yayınlanan sürüm değiştirilemez. Yeni değişiklikler yeni bir taslağa girer.",
        "start_draft": "Yeni taslak",
        "locked": "Bu tarif kilitli.",
        "figures": "Hesaplanan değerler",
        "no_figures": "Sunucuda bu sürüm için hesaplanan değer yok.",
        "read_only": "Tarifi düzenlemek için iPad veya web'de aç.",
        "empty": "Bu tarifin henüz sürümü yok.",
        "load_error": "Tarif yüklenemedi.",
        "retry": "Tekrar dene",
        "failed": "Sunucu değişikliği kabul etmedi.",
        "unsaved": "Kaydedilmemiş değişiklikler",
        "discard": "Değişiklikleri at",
    ]
}

/// Reads a number that the user typed, in the device format. This is input parsing, no calculation.
enum RecipeNumberInput {
    static func parse(_ text: String, locale: Locale = .current) -> Double? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        let formatter = NumberFormatter()
        formatter.locale = locale
        formatter.numberStyle = .decimal
        if let number = formatter.number(from: trimmed) { return number.doubleValue }
        return Double(trimmed.replacingOccurrences(of: ",", with: "."))
    }

    static func text(_ value: Double?, locale: Locale = .current) -> String {
        guard let value else { return "" }
        return value.formatted(.number.locale(locale).grouping(.never))
    }
}
