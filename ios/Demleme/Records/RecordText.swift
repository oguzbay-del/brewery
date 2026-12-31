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
        recordFields,
        devices,
        files,
        labels,
        yeast,
        calculation,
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
        "record.edit_denied": (
            """
            Bu kaydı değiştirme yetkiniz yok.
            """,
            """
            You don’t have permission to change this record.
            """
        ),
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

    private static let recordFields: Table = [
        "tank_edit.capacity": ("Kapasite (L)", "Capacity (L)"),
        "tank_edit.pressure": ("En yüksek basınç (bar)", "Maximum pressure (bar)"),
        "equipment_edit.name": ("Ad", "Name"),
        "equipment_edit.batch_volume": ("Parti hacmi (L)", "Batch volume (L)"),
        "equipment_edit.efficiency": ("Verim (%)", "Efficiency (%)"),
        "equipment_edit.boil_time": ("Kaynatma süresi (dk)", "Boil time (min)"),
        "equipment_edit.boil_off": ("Buharlaşma (L/sa)", "Boil-off (L/h)"),
        "equipment_edit.trub_loss": ("Tortu kaybı (L)", "Trub loss (L)"),
        "equipment_edit.fermenter_loss": ("Fermantör kaybı (L)", "Fermenter loss (L)"),
        "equipment_edit.mash_tun_volume": ("Mayşe kazanı hacmi (L)", "Mash tun volume (L)"),
        "equipment_edit.is_default": ("Varsayılan profil", "Default profile"),
        "equipment_edit.notes": ("Notlar", "Notes"),
    ]

    private static let devices: Table = [
        "device_pairing.none": ("Eşleştirilmedi", "Not paired"),
        "device_pairing.batch": ("Parti: {name}", "Batch: {name}"),
        "device_pairing.tank": ("Tank: {name}", "Tank: {name}"),
        "device_pairing.unknown_batch": ("Bir partiyle eşleştirildi", "Paired with a batch"),
        "device_pairing.unknown_tank": ("Bir tankla eşleştirildi", "Paired with a tank"),
        "device_pairing.target": ("Tank veya parti", "Tank or batch"),
        "device_pairing.loading": ("Tanklar ve partiler yükleniyor…", "Loading tanks and batches…"),
        "device_pairing.load_error": (
            """
            Tanklar ve partiler yüklenemedi.
            """,
            """
            The tanks and batches could not be loaded.
            """
        ),
        "device_pairing.stale": (
            "Cihaza yeni veri geldi. Eşleştirmeyi yeniden kaydedin.",
            "The device got new data. Save the pairing again."
        ),
        "device_pairing.closed": (
            "Bu parti kapalı. Başka bir parti seçin.",
            "This batch is closed. Select another one."
        ),
        "device_pairing.gone": (
            "Bu tank veya parti artık yok. Başka birini seçin.",
            "This tank or batch no longer exists. Select another one."
        ),
        "device_edit.remove_message": (
            "Cihazın veri adresi hemen durur.",
            "The data address of the device stops at once."
        ),
    ]

    private static let files: Table = [
        "batch_files.photos_title": ("Fotoğraflar ve dosyalar", "Photos and files"),
        "batch_files.scans_title": ("Taranmış demleme kâğıtları", "Scanned brew sheets"),
        "batch_files.photos_item": ("Parti dosyası", "Batch file"),
        "batch_files.scans_item": ("Demleme kâğıdı", "Brew sheet"),
        "batch_files.photos_empty": ("Bu partide fotoğraf yok.", "This batch has no photos."),
        "batch_files.scans_empty": (
            "Bu partide taranmış demleme kâğıdı yok.",
            "This batch has no scanned brew sheets."
        ),
        "batch_files.opening": ("Dosya açılıyor…", "Opening the file…"),
        "batch_files.open_error": ("Dosya açılamadı.", "The file could not be opened."),
    ]

    private static let labels: Table = [
        "label_sheet.title": ("Tank ve lot etiketleri", "Tank and lot labels"),
        "label_sheet.kind": ("Etiket türü", "Label for"),
        "label_sheet.vessel": ("Tanklar", "Tanks"),
        "label_sheet.lot": ("Stok lotları", "Stock lots"),
        "label_sheet.empty": ("Kayıt yok.", "No records."),
        "label_sheet.selected": ("{count} seçili (en çok {max})", "{count} selected (at most {max})"),
        "label_sheet.no_permission": ("Etiket yazdırma yetkiniz yok.", "You do not have permission to print labels."),
        "label_sheet.notice": (
            "Her yazdırma yeni QR kodlar üretir. Eski kodlar geçerli kalır.",
            "Each print issues new QR codes. Earlier codes stay valid."
        ),
        "label_sheet.print": ("Etiketleri yazdır", "Print labels"),
        "label_sheet.printing": ("Yazdırılıyor…", "Printing…"),
        "label_sheet.print_error": ("Etiket dosyası oluşturulamadı.", "The label file could not be created."),
    ]

    private static let yeast: Table = [
        "yeast.batch": ("Kaynak parti", "Source batch"),
        "yeast.batch_placeholder": ("Parti seçin", "Select a batch"),
    ]

    private static let calculation: Table = [
        "calculation.title": ("Hesaplama", "Calculation"),
        "calculation.description": (
            """
            Bu çalışma alanının hesap değerleri. Tarif hesabı bu değerleri henüz okumaz: her tarifte \
            kayıtlı seçenekleri kullanır.
            """,
            """
            The calculation values of this workspace. The recipe calculation does not read them yet: it \
            uses the options stored in each recipe.
            """
        ),
        "calculation.load_error": ("Hesap ayarları yüklenemedi.", "The calculation settings could not be loaded."),
        "calculation.read_only": (
            "Bu değerleri yalnız çalışma alanını yöneten bir üye değiştirebilir.",
            "Only a member who manages the workspace can change these values."
        ),
        "calculation.empty_hint": (
            "Hesap servisinin varsayılanını kullanmak için alanı boş bırakın.",
            "Leave a field empty to use the default of the calculation service."
        ),
        "calculation.bitterness": ("Acılık ve şerbetçiotu", "Bitterness and hops"),
        "calculation.mash": ("Mash ve steep", "Mash and steeping"),
        "calculation.default": ("Varsayılan", "Default"),
        "calculation.on": ("Açık", "On"),
        "calculation.off": ("Kapalı", "Off"),
        "calculation.save": ("Kaydet", "Save"),
        "calculation.ibu_equation": ("IBU modeli", "IBU model"),
        "calculation.hop_type_adj": ("Şerbetçiotu biçimi düzeltmesi", "Hop form adjustment"),
        "calculation.hop_leaf_adj_pct": ("Yaprak düzeltmesi", "Leaf hop adjustment"),
        "calculation.hop_plug_adj_pct": ("Tıpa (plug) düzeltmesi", "Plug hop adjustment"),
        "calculation.hop_pellet_adj_pct": ("Pellet düzeltmesi", "Pellet hop adjustment"),
        "calculation.hop_first_wort_adj_pct": ("İlk şıra (FWH) düzeltmesi", "First wort hop adjustment"),
        "calculation.hop_mash_adj_pct": ("Mash şerbetçiotu düzeltmesi", "Mash hop adjustment"),
        "calculation.mash_fg_adjust": (
            """
            Mash sıcaklığına göre FG düzeltmesi
            """,
            """
            FG adjustment for the mash temperature
            """
        ),
        "calculation.mash_fg_adj_temp_c": ("Referans mash sıcaklığı", "Reference mash temperature"),
        "calculation.mash_fg_adj_slope_pct_per_c": ("Derece başına değişim", "Change for each degree"),
        "calculation.steep_efficiency_pct": ("Steep verimi", "Steep efficiency"),
    ]
}
