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
        tankPlan,
        batchCost,
        organization,
    ]
}

private extension RecordText {
    static let correction: Table = [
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
}

private extension RecordText {
    static let record: Table = [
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
        "record.deleted": ("{name} silindi.", "{name} was deleted."),
        "record.stale": (
            "Kayıt değişti. Bu formu kapatıp yeniden açın.",
            "The record changed. Close this form and open it again."
        ),
    ]
}

private extension RecordText {
    static let recordFields: Table = [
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
}

private extension RecordText {
    static let devices: Table = [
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
        "device_key.title": ("Cihaz anahtarı", "Device key"),
        "device_key.warning": (
            "Bu anahtar bir kez gösterilir. Gizli tutun; tekrar gösterilemez.",
            "This key is shown once. Keep it secret; it cannot be shown again."
        ),
        "device_key.key": ("Anahtar", "Key"),
        "device_key.address": ("Veri adresi", "Data address"),
        "device_key.copy": ("Kopyala", "Copy"),
        "device_key.copied": ("Kopyalandı", "Copied"),
        "device_edit.remove_message": (
            "Cihazın veri adresi hemen durur.",
            "The data address of the device stops at once."
        ),
    ]
}

private extension RecordText {
    static let files: Table = [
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
}

private extension RecordText {
    static let labels: Table = [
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
}

private extension RecordText {
    static let yeast: Table = [
        "yeast.batch": ("Kaynak parti", "Source batch"),
        "yeast.batch_placeholder": ("Parti seçin", "Select a batch"),
    ]
}

private extension RecordText {
    static let calculation: Table = [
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

private extension RecordText {
    static let tankPlan: Table = [
        "tank_plan.title": ("Tank planı", "Tank plan"),
        "tank_plan.add": ("Tank planla", "Plan a tank"),
        "tank_plan.empty": ("Tank yok.", "There are no tanks."),
        "tank_plan.occupied": ("Dolu tank", "Tanks in use"),
        "tank_plan.fill": ("Hacim doluluğu", "Volume in tanks"),
        "tank_plan.free_soon": ("7 günde boşalacak", "Free within 7 days"),
        "tank_plan.none": ("Yok", "None"),
        "tank_plan.conflicts": ("Çakışma", "Conflicts"),
        "tank_plan.conflict": ("Çakışma", "Conflict"),
        "tank_plan.range": ("Aralık", "Range"),
        "tank_plan.weeks": ("{count} hafta", "{count} weeks"),
        "tank_plan.earlier": ("Önceki", "Earlier"),
        "tank_plan.later": ("Sonraki", "Later"),
        "tank_plan.today": ("Bugün", "Today"),
        "tank_plan.planned": ("Planlanan", "Planned"),
        "tank_plan.unknown_end": ("Bitiş belli değil", "End not known"),
        "tank_plan.remove": ("Planı kaldır", "Remove plan"),
        "tank_plan.remove_error": ("Plan kaldırılamadı.", "The plan was not removed."),
        "tank_plan.batch": ("Parti", "Batch"),
        "tank_plan.choose_batch": ("Parti seçin", "Choose a batch"),
        "tank_plan.vessel": ("Tank", "Tank"),
        "tank_plan.choose_vessel": ("Tank seçin", "Choose a tank"),
        "tank_plan.starts_on": ("Tanka giriş", "Into the tank"),
        "tank_plan.ends_on": ("Tankın boşalacağı gün", "Tank free again"),
        "tank_plan.ends_on_hint": (
            "Sıradaki parti, tankın boşalacağı gün girebilir.",
            "The next batch can start on the day when the tank is free."
        ),
        "tank_plan.volume": ("Hacim (L), isteğe bağlı", "Volume (L), optional"),
        "tank_plan.save": ("Planı kaydet", "Save plan"),
        "tank_plan.no_batch": ("Planlanacak açık parti yok.", "There is no open batch to plan."),
        "tank_plan.save_error": ("Plan kaydedilemedi.", "The plan was not saved."),
        "tank_plan.error_before_start": (
            "Boşalma günü giriş gününden sonra olmalı.",
            "The free day must be after the first day."
        ),
        "tank_plan.error_in_past": ("Plan geçmişte kalıyor.", "The plan is in the past."),
        "tank_plan.error_out_of_range": ("Bir değer aralık dışında.", "A value is out of range."),
        "tank_plan.error_batch_closed": ("Parti kapalı.", "The batch is closed."),
        "tank_plan.error_target_capacity_exceeded": (
            "Hacim tankın kapasitesinden fazla.",
            "The volume is more than the tank holds."
        ),
    ]
}

private extension RecordText {
    static let batchCost: Table = [
        "batch_cost.title": ("Parti maliyeti", "Batch cost"),
        "batch_cost.empty": ("Bu dönemde tamamlanan parti yok.", "There are no completed batches in this period."),
        "batch_cost.note": (
            "Yalnız malzeme, stok düşümlerinden. Su, enerji ve ambalaj malzemesi dahil değil.",
            "Ingredients only, from the stock deductions. Water, energy and packaging material are not included."
        ),
        "batch_cost.truncated": ("Yalnız en yeni 200 parti gösteriliyor.", "Only the newest 200 batches are shown."),
        "batch_cost.recipe": ("Tarif", "Recipe"),
        "batch_cost.all_recipes": ("Tüm tarifler", "All recipes"),
        "batch_cost.range": ("Dönem", "Period"),
        "batch_cost.range_quarter": ("3 ay", "3 months"),
        "batch_cost.range_year": ("12 ay", "12 months"),
        "batch_cost.range_all": ("Tümü", "All"),
        "batch_cost.average": ("Ortalama litre maliyeti", "Average cost per litre"),
        "batch_cost.total": ("Malzeme maliyeti", "Ingredient cost"),
        "batch_cost.outliers": ("Sapan parti", "Outlier batches"),
        "batch_cost.outlier_hint": (
            "Tarif medyanından %{threshold} veya daha fazla",
            "{threshold}% or more from the recipe median"
        ),
        "batch_cost.excluded": ("Hesaba girmeyen", "Not counted"),
        "batch_cost.excluded_hint": (
            "Fiyat, stok düşümü ya da hacim eksik",
            "Missing price, stock deduction or volume"
        ),
        "batch_cost.estimated": ("tahmini", "estimated"),
        "batch_cost.not_packaged": ("parti hacmi", "batch volume"),
        "batch_cost.no_baseline": ("3 partiden az", "Under 3 batches"),
        "batch_cost.status_incomplete": ("Eksik fiyat", "Missing price"),
        "batch_cost.status_no_price": ("Fiyat yok", "No price"),
        "batch_cost.status_no_consumption": ("Stok düşümü yok", "No stock deduction"),
        "batch_cost.status_no_volume": ("Hacim yok", "No volume"),
    ]
}

private extension RecordText {
    static let organization: Table = [
        "recipe_organization.title": ("Klasör ve etiketler", "Folders and tags"),
        "recipe_organization.folder_title": ("Klasörler", "Folders"),
        "recipe_organization.tag_title": ("Etiketler", "Tags"),
        "recipe_organization.folder_new": ("Yeni klasör", "New folder"),
        "recipe_organization.tag_new": ("Yeni etiket", "New tag"),
        "recipe_organization.add": ("Ekle", "Add"),
        "recipe_organization.name": ("Ad", "Name"),
        "recipe_organization.none": ("Henüz yok.", "None yet."),
        "recipe_organization.not_empty": (
            "Klasör boş değil. Önce içindekileri taşıyın.",
            "The folder is not empty. Move its contents first."
        ),
        "recipe_organization.exists": ("Bu ad zaten var.", "This name exists already."),
    ]
}
