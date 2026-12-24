import Foundation

/// Text of the iPhone "More" list and its delivery screens. The catalog key `phone_more.<key>`
/// wins when it exists; the table below is the fallback for a missing key.
enum PhoneMoreText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        text(key, [:], locale: locale)
    }

    /// Text with `{name}` placeholders replaced from `values`.
    static func text(_ key: String, _ values: [String: String], locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("phone_more.\(key)", values, locale: locale, fallback: table[key] ?? key)
    }

    /// Name of a batch step kind (`batch_steps.kind`). An unknown kind is shown as words.
    static func stepKind(_ kind: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        guard let name = table["step_\(kind)"] else { return PhoneLiveRead.words(kind) }
        return UiText.text("phone_more.step_\(kind)", locale: locale, fallback: name)
    }

    static func title(_ screen: PhoneMoreScreen, locale: KatalogLocale = .device) -> String {
        text("title_\(screen.rawValue)", locale: locale)
    }

    /// Texts of one delivery screen. The read-only screens have no action title.
    static func deliveryText(_ screen: PhoneDeliveryScreen, locale: KatalogLocale = .device) -> PhoneDeliveryText {
        let key = screen.rawValue.lowercased()
        return PhoneDeliveryText(
            title: text("title_\(key)", locale: locale),
            emptyTitle: text("empty_\(key)", locale: locale),
            emptyMessage: text("empty_message", locale: locale),
            searchPlaceholder: screen == .e36 ? UiText.text("search.title", locale: locale) : nil,
            actionTitle: nil,
            errorTitle: text("error", locale: locale),
            retryTitle: text("retry", locale: locale)
        )
    }

    /// Texts of the device-pairing screen (E30).
    static func pairingText(locale: KatalogLocale = .device) -> PhoneDevicePairingText {
        PhoneDevicePairingText(
            title: text("title_e30", locale: locale),
            pairedTitle: text("e30_paired", locale: locale),
            nearbyTitle: text("e30_nearby", locale: locale),
            scanTitle: text("e30_scan", locale: locale),
            stopScanTitle: text("e30_stop", locale: locale),
            pairTitle: text("e30_pair", locale: locale),
            emptyTitle: text("e30_empty", locale: locale),
            emptyMessage: text("e30_empty_message", locale: locale),
            retryTitle: text("retry", locale: locale),
            errorTitle: text("e30_error", locale: locale),
            otherTitle: text("e30_other", locale: locale),
            cancelTitle: text("e30_cancel", locale: locale)
        )
    }

    /// The calendar list range: today and the next 60 days, as `YYYY-MM-DD` in the device time zone.
    static func calendarRequest(from start: Date, calendar: Calendar = .current) -> PhoneDeliveryRequest {
        let end = calendar.date(byAdding: .day, value: 60, to: start) ?? start
        var request = PhoneDeliveryRequest()
        request.from = day(start, calendar: calendar)
        request.to = day(end, calendar: calendar)
        return request
    }

    private static func day(_ date: Date, calendar: Calendar) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static let english: [String: String] = [
        "title": "More",
        "section_recipe": "Recipe and library",
        "section_plan": "Calendar and search",
        "section_account": "Account",
        "title_e12": "Water profiles",
        "title_e13": "Mash and yeast",
        "title_e16": "Tools",
        "title_e17": "Ingredient library",
        "title_e27": "Fermentation profiles",
        "title_e29": "Equipment wizard",
        "title_e30": "Device pairing",
        "e30_paired": "Paired devices",
        "e30_nearby": "Nearby devices",
        "e30_scan": "Search for devices",
        "e30_stop": "Stop searching",
        "e30_pair": "Pair",
        "e30_empty": "No devices",
        "e30_empty_message": "No paired devices yet.",
        "e30_error": "The request failed",
        "e30_other": "Other",
        "e30_cancel": "Cancel",
        "title_e32": "Calendar",
        "title_e33": "Mead, cider and seltzer",
        "title_e36": "Search",
        "title_e48": "Account",
        "title_e49": "Tank detail",
        "title_e50": "Lot traceability",
        "title_e51": "Calculation explanation",
        "section_production": "Today and production",
        "section_inbox": "Notifications and help",
        "title_e15": "Batch summary",
        "title_e19": "Today",
        "title_e20": "Approvals",
        "title_e22": "CIP records",
        "title_e25": "Yeast",
        "title_e26": "Report summaries",
        "title_e61": "Notifications",
        "title_e62": "Sign-in methods",
        "title_e63": "Help and support",
        "empty_e19": "Nothing is due today",
        "empty_e20": "No recipe waits for approval",
        "empty_e22": "No CIP records",
        "empty_e25": "No yeast harvests",
        "empty_e61": "No notifications",
        "empty_e15": "No summary values yet",
        "notifications_active": "Active",
        "notifications_history": "History",
        "notification_approve": "Acknowledge",
        "notification_postpone": "Snooze 1 h",
        "notification_ignore": "Dismiss",
        "notification_state_snoozed": "Snoozed",
        "notification_state_acknowledged": "Acknowledged",
        "notification_state_dismissed": "Dismissed",
        "notification_state_resolved": "Resolved",
        "complete_task": "Complete: {task} {time}",
        "today_due_tasks": "Due tasks",
        "today_brew_days": "Brew days",
        "today_batches": "Active batches",
        "today_notes": "Unread notifications",
        "approval_in_review": "In review",
        "approval_approved": "Approved, waiting for release",
        "yeast_harvests": "Harvests",
        "cip_runs": "CIP runs",
        "cip_result_pass": "Pass",
        "cip_result_fail": "Fail",
        "summary_steps": "Steps done",
        "summary_plan": "Plan",
        "summary_difference": "Difference",
        "step_prepare": "Prepare",
        "step_mash": "Mash",
        "step_boil": "Boil",
        "step_ferment": "Fermentation",
        "step_package": "Packaging",
        "empty_e27": "No fermentation profiles",
        "empty_e32": "No planned batches",
        "empty_e33": "No mead, cider or seltzer recipes",
        "empty_e36": "No results",
        "empty_message": "Nothing to show yet.",
        "error": "The list could not be loaded.",
        "retry": "Try again",
        "quick_batch_title": "Quick batch",
        "quick_batch_recipe": "Approved recipe",
        "quick_batch_empty": "No approved recipe. Publish a recipe on iPad or the web.",
        "quick_batch_submitting": "Creating the batch",
        "quick_batch_error": "The batch was not created. Try again.",
        "quick_batch_start": "Start batch",
        "quick_batch_created": "Batch created: {code}",
        "quick_batch_ok": "OK",
    ]

    static let turkish: [String: String] = [
        "title": "Diğer",
        "section_recipe": "Tarif ve kütüphane",
        "section_plan": "Takvim ve arama",
        "section_account": "Hesap",
        "title_e12": "Su profilleri",
        "title_e13": "Mash ve maya",
        "title_e16": "Araçlar",
        "title_e17": "Malzeme kütüphanesi",
        "title_e27": "Fermantasyon profilleri",
        "title_e29": "Ekipman sihirbazı",
        "title_e30": "Cihaz eşleştirme",
        "e30_paired": "Eşleşmiş cihazlar",
        "e30_nearby": "Yakındaki cihazlar",
        "e30_scan": "Cihaz ara",
        "e30_stop": "Aramayı durdur",
        "e30_pair": "Eşleştir",
        "e30_empty": "Cihaz yok",
        "e30_empty_message": "Henüz eşleşmiş cihaz yok.",
        "e30_error": "İstek başarısız",
        "e30_other": "Diğer",
        "e30_cancel": "Vazgeç",
        "title_e32": "Takvim",
        "title_e33": "Mead, cider ve seltzer",
        "title_e36": "Arama",
        "title_e48": "Hesap",
        "title_e49": "Tank detayı",
        "title_e50": "Lot izlenebilirliği",
        "title_e51": "Hesap açıklaması",
        "section_production": "Bugün ve üretim",
        "section_inbox": "Bildirimler ve yardım",
        "title_e15": "Parti özeti",
        "title_e19": "Bugün",
        "title_e20": "Onay bekleyenler",
        "title_e22": "CIP kayıtları",
        "title_e25": "Maya",
        "title_e26": "Rapor özetleri",
        "title_e61": "Bildirimler",
        "title_e62": "Giriş yöntemleri",
        "title_e63": "Yardım ve destek",
        "empty_e19": "Bugün yapılacak iş yok",
        "empty_e20": "Onay bekleyen tarif yok",
        "empty_e22": "CIP kaydı yok",
        "empty_e25": "Maya hasadı yok",
        "empty_e61": "Bildirim yok",
        "empty_e15": "Henüz özet değeri yok",
        "notifications_active": "Etkin",
        "notifications_history": "Geçmiş",
        "notification_approve": "Gördüm",
        "notification_postpone": "1 sa ertele",
        "notification_ignore": "Yok say",
        "notification_state_snoozed": "Ertelendi",
        "notification_state_acknowledged": "Görüldü",
        "notification_state_dismissed": "Yok sayıldı",
        "notification_state_resolved": "Çözüldü",
        "complete_task": "Tamamla: {task} {time}",
        "today_due_tasks": "Yapılacak işler",
        "today_brew_days": "Demleme günleri",
        "today_batches": "Etkin partiler",
        "today_notes": "Okunmamış bildirimler",
        "approval_in_review": "İncelemede",
        "approval_approved": "Onaylandı, serbest bırakma bekliyor",
        "yeast_harvests": "Hasatlar",
        "cip_runs": "CIP çalışmaları",
        "cip_result_pass": "Geçti",
        "cip_result_fail": "Kaldı",
        "summary_steps": "Tamamlanan adım",
        "summary_plan": "Plan",
        "summary_difference": "Fark",
        "step_prepare": "Hazırlık",
        "step_mash": "Mash",
        "step_boil": "Kaynatma",
        "step_ferment": "Fermantasyon",
        "step_package": "Ambalaj",
        "empty_e27": "Fermantasyon profili yok",
        "empty_e32": "Planlanmış parti yok",
        "empty_e33": "Mead, cider veya seltzer tarifi yok",
        "empty_e36": "Sonuç yok",
        "empty_message": "Henüz gösterilecek bir şey yok.",
        "error": "Liste yüklenemedi.",
        "retry": "Tekrar dene",
        "quick_batch_title": "Hızlı parti",
        "quick_batch_recipe": "Onaylı tarif",
        "quick_batch_empty": "Onaylı tarif yok. Tarifi iPad veya web'de yayınla.",
        "quick_batch_submitting": "Parti oluşturuluyor",
        "quick_batch_error": "Parti oluşturulamadı. Tekrar dene.",
        "quick_batch_start": "Partiyi başlat",
        "quick_batch_created": "Parti oluşturuldu: {code}",
        "quick_batch_ok": "Tamam",
    ]
}
