import Foundation

/// Text of the record screens (edit, delete, pair, correct, labels, files) that the shared catalog
/// does not have. The words are the words of the web (`web/src/i18n/shell-text.json`). A catalog
/// text with the same key wins.
enum RecordText {
    typealias Table = [String: (turkish: String, english: String)]

    static func text(
        _ key: String,
        _ values: [String: String] = [:],
        locale: KatalogLocale = .device
    ) -> String {
        let entry = tables.lazy.compactMap { $0[key] }.first
        let fallback = locale == .tr ? entry?.turkish : entry?.english
        return UiText.text(key, values, locale: locale, fallback: fallback)
    }

    static let tables: [Table] = [
        correction,
        record,
    ]

    private static let correction: Table = [
        "stock_correction.title": ("Stok düzelt", "Correct stock"),
        "stock_correction.hint": (
            "Kayıp, hasarlı lot veya yanlış kayıt için kullanın. Neden, stok geçmişinde kalır.",
            "Use this for a loss, a damaged lot or a wrong record. The reason stays in the stock history."
        ),
        "stock_correction.kind": ("Düzeltme türü", "Correction type"),
        "stock_correction.kind_adjust": ("Fark (+ veya −)", "Difference (+ or −)"),
        "stock_correction.kind_count": ("Stoktaki doğru miktar", "Correct amount in stock"),
        "stock_correction.amount": ("Miktar ({unit})", "Amount ({unit})"),
        "stock_correction.reason": ("Neden", "Reason"),
        "stock_correction.save": ("Düzeltmeyi kaydet", "Save correction"),
        "stock_correction.open": ("Düzelt: {lot}", "Correct: {lot}"),
        "stock_correction.invalid": (
            "Sıfırdan farklı bir miktar girin, örneğin −0,5. Stoktaki doğru miktar sıfır olabilir, eksi olamaz.",
            "Enter an amount other than zero, for example −0.5. A correct amount in stock can be zero, not negative."
        ),
    ]

    private static let record: Table = [
        "record.edit": ("Düzenle", "Edit"),
        "record.save": ("Kaydet", "Save"),
        "record.cancel": ("Vazgeç", "Cancel"),
        "record.edit_denied": ("Bu kaydı değiştirme yetkiniz yok.", "You don’t have permission to change this record."),
        "record.edit_invalid": ("İşaretli alanları kontrol edin.", "Check the marked fields."),
        "record.edit_taken": ("Bu kodu başka bir kayıt kullanıyor.", "Another record already uses this code."),
        "record.edit_failed": ("Değişiklik kaydedilmedi. Yeniden deneyin.", "The change was not saved. Try again."),
        "record.delete": ("Sil", "Delete"),
        "record.delete_title": ("{name} silinsin mi?", "Delete {name}?"),
        "record.delete_denied": ("Bu kaydı silme yetkiniz yok.", "You don’t have permission to delete this record."),
        "record.delete_failed": ("Kayıt silinmedi. Yeniden deneyin.", "The record was not deleted. Try again."),
        "record.delete_vessel_occupied": (
            "Bu tankta bir parti var. Önce partiyi taşıyın.",
            "A batch is in this tank. Move the batch first."
        ),
        "record.body_restore": (
            "30 gün içinde Ayarlar › Veriler bölümünden geri alabilirsiniz.",
            "You can restore it for 30 days in Settings › Data."
        ),
        "record.body_tank": (
            "Tank, tank listelerinden çıkar. İçinde parti varsa önce partiyi taşıyın.",
            "The tank leaves the tank lists. If it holds a batch, move the batch first."
        ),
        "record.stale": (
            "Kayıt değişti. Bu formu kapatıp yeniden açın.",
            "The record changed. Close this form and open it again."
        ),
    ]
}
