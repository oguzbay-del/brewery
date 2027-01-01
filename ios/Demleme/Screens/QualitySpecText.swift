import Foundation

/// Text of the target ranges (E21) that the shared catalog does not have. The words are the words of
/// the web (`web/src/screens/e21/text.ts`). A catalog text with the same key wins.
enum QualitySpecText {
    static func text(
        _ key: String,
        _ values: [String: String] = [:],
        locale: KatalogLocale = .device
    ) -> String {
        let entry = table[key]
        let fallback = locale == .tr ? entry?.turkish : entry?.english
        return UiText.text("e21.quality.spec.\(key)", values, locale: locale, fallback: fallback)
    }

    static func parameter(_ code: String, locale: KatalogLocale = .device) -> String {
        UiText.text("e21.quality.metric.\(code)", locale: locale, fallback: code)
    }

    static func notice(_ notice: QualitySpecNotice, locale: KatalogLocale = .device) -> String {
        let key = switch notice {
        case .failed: "save_failed"
        case .forbidden: "save_forbidden"
        case .stale: "stale"
        }
        return text(key, locale: locale)
    }

    static func issue(_ issue: QualitySpecDraft.Issue, locale: KatalogLocale = .device) -> String {
        switch issue {
        case .unreadableMinimum: DailyInput.invalidMessage(text("min", locale: locale), locale: locale)
        case .unreadableMaximum: DailyInput.invalidMessage(text("max", locale: locale), locale: locale)
        case .limitRequired: text("limit_required", locale: locale)
        case .orderInvalid: text("order_invalid", locale: locale)
        }
    }

    /// A server number for display and as the start value of a field.
    static func number(_ value: Double) -> String {
        value.formatted(.number.grouping(.never).precision(.fractionLength(0...6)))
    }

    static func limits(_ range: QualityTargetRange) -> String {
        let unit = QualitySpecDraft.unit(range.parameter)
        switch (range.min.map(number), range.max.map(number)) {
        case let (low?, high?): return "\(low)–\(high) \(unit)"
        case let (low?, nil): return "≥ \(low) \(unit)"
        case let (nil, high?): return "≤ \(high) \(unit)"
        case (nil, nil): return "—"
        }
    }

    static let table: [String: (turkish: String, english: String)] = [
        "title": ("Hedef aralıklar", "Target ranges"),
        "empty": ("Tarifte spesifikasyon sınırı yok.", "The recipe has no spec limits."),
        "add_title": ("Hedef aralık ekle", "Add a target range"),
        "edit_title": ("Hedef aralığı değiştir: {parameter}", "Change the target range: {parameter}"),
        "parameter": ("Parametre", "Parameter"),
        "min": ("En az", "Min"),
        "max": ("En çok", "Max"),
        "note": ("Not", "Note"),
        "add": ("Aralığı ekle", "Add range"),
        "save": ("Aralığı kaydet", "Save range"),
        "cancel": ("Vazgeç", "Cancel"),
        "limit_required": ("En az veya en çok değerini girin.", "Enter a minimum or a maximum."),
        "order_invalid": (
            "En az değeri, en çok değerinden büyük olamaz.",
            "The minimum must not be more than the maximum."
        ),
        "edit": ("Düzenle", "Edit"),
        "delete": ("Sil", "Delete"),
        "delete_title": ("Hedef aralık silinsin mi?", "Delete the target range?"),
        "delete_description": (
            """
            Bu parametrenin sonuçları artık serbest bırakmayı engellemez. Bu, tarifin tüm partileri \
            için geçerlidir.
            """,
            """
            The results of this parameter will no longer block a release. This applies to all batches \
            of the recipe.
            """
        ),
        "save_failed": (
            "Hedef aralık kaydedilemedi. Değerleri kontrol edip yeniden deneyin.",
            "The target range could not be saved. Check the values and try again."
        ),
        "save_forbidden": ("Hedef aralıkları değiştirme yetkiniz yok.", "You cannot change target ranges."),
        "stale": (
            "Hedef aralık bu arada değişti. Güncel değerleri kontrol edin.",
            "The target range changed in the meantime. Check the current values."
        ),
        "reason_title": ("Değişiklik gerekçesi", "Reason for the change"),
        "reason_hint": (
            "Şu partilerde şimdiki aralığın dışında sonuç var: {batches}. Aralığın neden değiştiğini yazın.",
            "These batches have a result outside the present range: {batches}. Write why the range changes."
        ),
        "reason": ("Gerekçe", "Reason"),
        "reason_save": ("Gerekçeyle kaydet", "Save with the reason"),
    ]
}
