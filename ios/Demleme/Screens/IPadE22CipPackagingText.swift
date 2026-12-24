import Foundation

/// Text of the E22 iPad CIP and packaging records screen. The catalog key
/// `ipad_e22.<key>` wins when it exists; the tables below give the Turkish and
/// English text until then.
enum IPadE22CipPackagingText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        text(key, fallback: key, locale: locale)
    }

    static func text(_ key: String, fallback: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("ipad_e22.\(key)", locale: locale, fallback: table[key] ?? fallback)
    }

    static let english: [String: String] = [
        "title": "CIP records",
        "loading": "Loading",
        "empty_title": "No CIP records",
        "empty_message": "No clean-in-place log is recorded yet.",
        "error_title": "The list could not be loaded.",
        "error_message": "Check the network and try again.",
        "permission_title": "No permission to view CIP records",
        "permission_message": "Your role in this workspace cannot view CIP records.",
        "action_retry": "Try again",
        "action_new_cip_log": "New CIP log",
        "action_packaging_run": "Packaging run",
        "result_pass": "Pass",
        "result_fail": "Fail",
        "target_kind_vessel": "Vessel",
        "target_kind_container": "Container",
        "confirm": "Save",
        "cancel": "Cancel",
        "create_cip_title": "New CIP log",
        "create_packaging_title": "New packaging run",
        "lookup_title": "Read a packaging run",
        "target_kind_label": "Target kind",
        "target_ids_label": "Target IDs",
        "program_label": "Program",
        "started_at_label": "Start time",
        "ended_at_label": "End time",
        "result_label": "Result",
        "chemical_label": "Chemical",
        "concentration_label": "Concentration",
        "temperature_label": "Temperature",
        "note_label": "Note",
        "batch_id_label": "Batch ID",
        "package_type_id_label": "Package type ID",
        "planned_volume_label": "Planned volume (L)",
        "packaging_run_id_label": "Packaging run ID",
        "lookup_button": "Load",
        "packaging_run_details": "Packaging run",
        "filled_count_label": "Filled count",
        "filled_volume_label": "Filled volume (L)",
        "loss_volume_label": "Loss volume (L)",
        "container_count_label": "Containers",
        "created_at_label": "Created at",
    ]

    static let turkish: [String: String] = [
        "title": "CIP kayıtları",
        "loading": "Yükleniyor",
        "empty_title": "CIP kaydı yok",
        "empty_message": "Henüz bir temizleme (CIP) kaydı girilmedi.",
        "error_title": "Liste yüklenemedi.",
        "error_message": "Ağı denetleyin ve tekrar deneyin.",
        "permission_title": "CIP kayıtlarını görme yetkiniz yok",
        "permission_message": "Rolünüz bu çalışma alanında CIP kayıtlarına izin vermiyor.",
        "action_retry": "Tekrar dene",
        "action_new_cip_log": "Yeni CIP kaydı",
        "action_packaging_run": "Ambalaj çalışması",
        "result_pass": "Geçti",
        "result_fail": "Kaldı",
        "target_kind_vessel": "Kap",
        "target_kind_container": "Konteyner",
        "confirm": "Kaydet",
        "cancel": "Vazgeç",
        "create_cip_title": "Yeni CIP kaydı",
        "create_packaging_title": "Yeni ambalaj çalışması",
        "lookup_title": "Ambalaj çalışması oku",
        "target_kind_label": "Hedef türü",
        "target_ids_label": "Hedef kimlikleri",
        "program_label": "Program",
        "started_at_label": "Başlangıç zamanı",
        "ended_at_label": "Bitiş zamanı",
        "result_label": "Sonuç",
        "chemical_label": "Kimyasal",
        "concentration_label": "Derişim",
        "temperature_label": "Sıcaklık",
        "note_label": "Not",
        "batch_id_label": "Parti kimliği",
        "package_type_id_label": "Paket türü kimliği",
        "planned_volume_label": "Planlanan hacim (L)",
        "packaging_run_id_label": "Ambalaj çalışması kimliği",
        "lookup_button": "Yükle",
        "packaging_run_details": "Ambalaj çalışması",
        "filled_count_label": "Doldurulan sayı",
        "filled_volume_label": "Doldurulan hacim (L)",
        "loss_volume_label": "Kayıp hacim (L)",
        "container_count_label": "Konteyner",
        "created_at_label": "Oluşturulma",
    ]
}
