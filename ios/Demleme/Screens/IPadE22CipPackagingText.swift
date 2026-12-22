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
        "no_vessel": "No vessel",
        "result_pass": "Pass",
        "result_fail": "Fail",
        "status_planned": "Planned",
        "status_running": "Running",
        "status_in_progress": "In progress",
        "status_completed": "Completed",
        "status_failed": "Failed",
        "status_cancelled": "Cancelled",
        "vessel_label": "Vessel",
        "result_label": "Result",
        "notes_label": "Notes",
        "confirm": "Save",
        "cancel": "Cancel",
        "create_cip_title": "New CIP log",
        "create_packaging_title": "New packaging run",
        "lookup_title": "Read a packaging run",
        "batch_id_label": "Batch ID",
        "packaging_run_id_label": "Packaging run ID",
        "packaged_volume_label": "Packaged volume (L)",
        "package_count_label": "Package count",
        "lookup_button": "Load",
        "packaging_status_label": "Status",
        "packaging_run_details": "Packaging run",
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
        "no_vessel": "Kap yok",
        "result_pass": "Geçti",
        "result_fail": "Kaldı",
        "status_planned": "Planlandı",
        "status_running": "Çalışıyor",
        "status_in_progress": "Sürüyor",
        "status_completed": "Tamamlandı",
        "status_failed": "Başarısız",
        "status_cancelled": "İptal edildi",
        "vessel_label": "Kap",
        "result_label": "Sonuç",
        "notes_label": "Not",
        "confirm": "Kaydet",
        "cancel": "Vazgeç",
        "create_cip_title": "Yeni CIP kaydı",
        "create_packaging_title": "Yeni ambalaj çalışması",
        "lookup_title": "Ambalaj çalışması oku",
        "batch_id_label": "Parti kimliği",
        "packaging_run_id_label": "Ambalaj çalışması kimliği",
        "packaged_volume_label": "Ambalaj hacmi (L)",
        "package_count_label": "Paket sayısı",
        "lookup_button": "Yükle",
        "packaging_status_label": "Durum",
        "packaging_run_details": "Ambalaj çalışması",
    ]
}
